import { useEffect, useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { FolderMinus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/Button";
import { Checkbox } from "@/components/ui/Checkbox";
import { Dialog } from "@/components/ui/Dialog";
import { keys } from "@/hooks/queries";
import { TokensAPI } from "@/ipc/tokens";
import { plural, tildify } from "@/lib/format";
import { kindDef, tokenName } from "@/lib/tokenKinds";
import type { RemovalSummary, Token } from "@/lib/types";

export function summaryText(s: RemovalSummary, removeFiles: boolean) {
  const parts = [plural(s.removed.length, "token")];
  if (removeFiles) {
    parts.push(plural(s.files_deleted, "decoy", "decoys"));
    if (s.folders_deleted > 0) parts.push(plural(s.folders_deleted, "empty folder"));
  }
  return `Removed ${parts.join(", ")}`;
}

export function RemovalDialog({
  tokens: incoming,
  open,
  onClose,
  onRemoved,
  beforeInvalidate,
}: {
  tokens: Token[];
  open: boolean;
  onClose: () => void;
  onRemoved?: (s: RemovalSummary) => void;
  beforeInvalidate?: (ids: string[]) => Promise<void>;
}) {
  const qc = useQueryClient();
  const [removeFiles, setRemoveFiles] = useState(true);
  const last = useRef(incoming);
  if (incoming.length > 0) last.current = incoming;
  const tokens = last.current;

  useEffect(() => {
    if (open) setRemoveFiles(true);
  }, [open]);

  const remove = useMutation({
    mutationFn: () => TokensAPI.deleteMany(tokens.map((t) => t.id), removeFiles),
    onSuccess: async (s) => {
      onClose();
      await beforeInvalidate?.(s.removed);
      await qc.invalidateQueries({ queryKey: keys.tokens });
      qc.invalidateQueries({ queryKey: keys.alertsAll });
      qc.invalidateQueries({ queryKey: keys.counts });
      qc.invalidateQueries({ queryKey: keys.chain });
      qc.invalidateQueries({ queryKey: ["autonomous-scan"] });
      if (s.failed.length > 0) {
        toast.error(`${plural(s.failed.length, "token")} couldn't be removed`, { description: s.failed[0].reason });
      }
      if (s.removed.length > 0) {
        toast.success(summaryText(s, removeFiles), {
          description: removeFiles ? undefined : "The decoy files are still on disk.",
        });
      }
      onRemoved?.(s);
    },
    onError: (e: Error) => toast.error("Couldn't remove", { description: e.message }),
  });

  const single = tokens.length === 1;
  const folders = Array.from(new Set(tokens.flatMap((t) => t.created_dirs))).sort((a, b) => b.length - a.length);
  const anyRepo = tokens.some((t) => kindDef(t.kind).isDirectory);

  return (
    <Dialog
      open={open}
      onClose={() => !remove.isPending && onClose()}
      tone="danger"
      width="max-w-lg"
      title={single ? `Remove ${tokenName(tokens[0])}?` : `Remove ${plural(tokens.length, "token")}?`}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={remove.isPending} data-autofocus>
            Cancel
          </Button>
          <Button variant="danger" busy={remove.isPending} onClick={() => remove.mutate()}>
            {removeFiles ? (single ? "Remove token and decoy" : `Remove ${tokens.length} and their decoys`) : "Stop watching"}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <p>
          ZHoneyPot stops watching {single ? "it" : "them"} and deletes {single ? "its" : "their"} alerts. The alert chain is re-sealed
          over the alerts that remain.
        </p>

        <ul className="max-h-48 space-y-1 overflow-y-auto rounded-sm bg-sunken p-2">
          {tokens.map((t) => {
            const Icon = kindDef(t.kind).icon;
            return (
              <li key={t.id} className="flex items-center gap-2.5 px-1 py-1">
                <Icon className="h-3.5 w-3.5 shrink-0 text-ink-3" strokeWidth={1.75} />
                <span className="min-w-0 flex-1 truncate font-mono text-[11.5px] text-ink">{tildify(t.path)}</span>
              </li>
            );
          })}
        </ul>

        <Checkbox
          checked={removeFiles}
          onChange={setRemoveFiles}
          label={`Also delete the decoy ${anyRepo ? "files and repositories" : single ? "file" : "files"}`}
          description="Recommended. A decoy nobody watches is just clutter, and could fool you later."
        />

        {removeFiles && folders.length > 0 && (
          <div className="flex gap-2.5 rounded-sm border border-line px-3 py-2.5">
            <FolderMinus className="mt-0.5 h-4 w-4 shrink-0 text-ink-3" strokeWidth={1.75} />
            <div className="min-w-0 text-[12.5px]">
              <p className="text-ink-2">Folders ZHoneyPot created for {single ? "it" : "them"} are removed too, but only if they end up empty:</p>
              <p className="mt-1 break-all font-mono text-[11px] text-ink">{folders.map(tildify).join("  ")}</p>
            </div>
          </div>
        )}
      </div>
    </Dialog>
  );
}
