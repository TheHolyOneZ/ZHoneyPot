import { useId, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { Floating } from "./Floating";
import type { Anchor } from "./Floating";
import { OptionList, useTypeahead } from "./OptionList";

export interface MenuItem {
  key: string;
  label: string;
  hint?: ReactNode;
  icon?: ReactNode;
  danger?: boolean;
  disabled?: boolean;
  onSelect: () => void;
}

interface TriggerProps {
  ref: React.RefObject<HTMLButtonElement | null>;
  onClick: () => void;
  onKeyDown: (e: React.KeyboardEvent) => void;
  "aria-haspopup": "menu";
  "aria-expanded": boolean;
  "aria-controls": string;
}

export function useMenuKeys(items: MenuItem[], open: boolean, setOpen: (v: boolean) => void, active: number, setActive: (i: number) => void, onDone?: () => void) {
  const typeahead = useTypeahead(items.map((i) => i.label), setActive);
  const pick = (i: number) => {
    const item = items[i];
    if (!item || item.disabled) return;
    setOpen(false);
    onDone?.();
    item.onSelect();
  };
  const next = (from: number, dir: 1 | -1) => {
    const n = items.length;
    for (let k = 1; k <= n; k++) {
      const i = (from + dir * k + n * 2) % n;
      if (!items[i].disabled) return i;
    }
    return from;
  };
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (!open) {
      if (["ArrowDown", "Enter", " "].includes(e.key)) {
        e.preventDefault();
        setOpen(true);
        setActive(next(-1, 1));
      }
      return;
    }
    if (e.key === "ArrowDown") (e.preventDefault(), setActive(next(active, 1)));
    else if (e.key === "ArrowUp") (e.preventDefault(), setActive(next(active < 0 ? 0 : active, -1)));
    else if (e.key === "Enter" || e.key === " ") (e.preventDefault(), pick(active));
    else if (e.key === "Escape") (e.preventDefault(), e.stopPropagation(), setOpen(false), onDone?.());
    else if (e.key === "Tab") setOpen(false);
    else if (typeahead(e.key, active)) e.preventDefault();
  };
  return { pick, onKeyDown };
}

export function Menu({
  items,
  trigger,
  align = "end",
}: {
  items: MenuItem[];
  trigger: (props: TriggerProps) => ReactNode;
  align?: "start" | "end";
}) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const ref = useRef<HTMLButtonElement>(null);
  const id = useId();
  const { pick, onKeyDown } = useMenuKeys(items, open, setOpen, active, setActive, () => ref.current?.focus());

  return (
    <>
      {trigger({
        ref,
        onClick: () => {
          setActive(-1);
          setOpen(!open);
        },
        onKeyDown,
        "aria-haspopup": "menu",
        "aria-expanded": open,
        "aria-controls": id,
      })}
      <Floating open={open} anchor={ref} onClose={() => setOpen(false)} align={align} id={id} className="min-w-[200px]">
        <OptionList
          role="menu"
          idPrefix={id}
          items={items.map(({ onSelect: _s, ...rest }) => rest)}
          active={active}
          onActive={setActive}
          onPick={pick}
        />
      </Floating>
    </>
  );
}

export function PointMenu({
  at,
  items,
  onClose,
}: {
  at: { x: number; y: number } | null;
  items: MenuItem[];
  onClose: () => void;
}) {
  const [active, setActive] = useState(-1);
  const last = useRef(at);
  if (at) last.current = at;
  const x = last.current?.x ?? -9999;
  const y = last.current?.y ?? -9999;
  const anchor: Anchor = useMemo(() => ({ x, y }), [x, y]);
  const { pick } = useMenuKeys(items, at !== null, (v) => !v && onClose(), active, setActive);
  return (
    <Floating open={at !== null} anchor={anchor} onClose={onClose} gap={2} className="min-w-[180px]">
      <OptionList role="menu" idPrefix="ctx" items={items.map(({ onSelect: _s, ...rest }) => rest)} active={active} onActive={setActive} onPick={pick} />
    </Floating>
  );
}
