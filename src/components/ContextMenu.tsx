import { useEffect, useState } from "react";
import { Copy, TextSelect } from "lucide-react";
import { toast } from "sonner";
import { PointMenu } from "@/components/ui/Menu";
import type { MenuItem } from "@/components/ui/Menu";

export function ContextMenu() {
  const [at, setAt] = useState<{ x: number; y: number } | null>(null);
  const [items, setItems] = useState<MenuItem[]>([]);

  useEffect(() => {
    const onContext = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (target.closest("input, textarea, [contenteditable='true']")) return;
      e.preventDefault();

      const selection = window.getSelection()?.toString().trim() ?? "";
      const copyEl = target.closest<HTMLElement>("[data-copy]");
      const next: MenuItem[] = [];
      const copy = (text: string, what: string) => () =>
        navigator.clipboard.writeText(text).then(
          () => toast.success(`${what} copied`),
          () => toast.error("Couldn't reach the clipboard"),
        );

      if (selection) {
        next.push({ key: "copy", label: "Copy", icon: <Copy className="h-3.5 w-3.5" />, onSelect: copy(selection, "Selection") });
      }
      if (copyEl?.dataset.copy) {
        const label = copyEl.dataset.copyLabel ?? "value";
        next.push({
          key: "copy-value",
          label: `Copy ${label}`,
          hint: copyEl.dataset.copy.length > 48 ? copyEl.dataset.copy.slice(0, 46) + "…" : copyEl.dataset.copy,
          icon: <TextSelect className="h-3.5 w-3.5" />,
          onSelect: copy(copyEl.dataset.copy, label[0].toUpperCase() + label.slice(1)),
        });
      }
      if (next.length === 0) {
        setAt(null);
        return;
      }
      setItems(next);
      setAt({ x: e.clientX, y: e.clientY });
    };
    document.addEventListener("contextmenu", onContext);
    return () => document.removeEventListener("contextmenu", onContext);
  }, []);

  return <PointMenu at={at} items={items} onClose={() => setAt(null)} />;
}
