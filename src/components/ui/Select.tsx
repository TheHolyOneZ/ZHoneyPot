import { useId, useRef, useState } from "react";
import type { ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { Floating } from "./Floating";
import { OptionList, useTypeahead } from "./OptionList";
import { cn } from "@/lib/cn";

export interface SelectOption<T extends string> {
  value: T;
  label: string;
  hint?: ReactNode;
  icon?: ReactNode;
}

interface Props<T extends string> {
  value: T | null;
  onChange: (v: T) => void;
  options: SelectOption<T>[];
  placeholder?: string;
  ariaLabel: string;
  className?: string;
  disabled?: boolean;
}

export function Select<T extends string>({ value, onChange, options, placeholder = "Choose…", ariaLabel, className, disabled }: Props<T>) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const trigger = useRef<HTMLButtonElement>(null);
  const id = useId();
  const selected = options.findIndex((o) => o.value === value);
  const current = options[selected];
  const typeahead = useTypeahead(
    options.map((o) => o.label),
    (i) => (open ? setActive(i) : onChange(options[i].value)),
  );

  const show = () => {
    if (disabled) return;
    setActive(selected >= 0 ? selected : 0);
    setOpen(true);
  };
  const pick = (i: number) => {
    onChange(options[i].value);
    setOpen(false);
    trigger.current?.focus();
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    const n = options.length;
    if (!open) {
      if (["ArrowDown", "ArrowUp", "Enter", " "].includes(e.key)) {
        e.preventDefault();
        show();
      } else if (typeahead(e.key, selected)) e.preventDefault();
      return;
    }
    switch (e.key) {
      case "ArrowDown":
        e.preventDefault();
        setActive((a) => (a + 1) % n);
        break;
      case "ArrowUp":
        e.preventDefault();
        setActive((a) => (a - 1 + n) % n);
        break;
      case "Home":
        e.preventDefault();
        setActive(0);
        break;
      case "End":
        e.preventDefault();
        setActive(n - 1);
        break;
      case "Enter":
      case " ":
        e.preventDefault();
        if (active >= 0) pick(active);
        break;
      case "Escape":
        e.preventDefault();
        e.stopPropagation();
        setOpen(false);
        break;
      case "Tab":
        setOpen(false);
        break;
      default:
        if (typeahead(e.key, active)) e.preventDefault();
    }
  };

  return (
    <>
      <button
        ref={trigger}
        type="button"
        role="combobox"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={`${id}-list`}
        aria-activedescendant={open && active >= 0 ? `${id}-opt-${active}` : undefined}
        disabled={disabled}
        onClick={() => (open ? setOpen(false) : show())}
        onKeyDown={onKeyDown}
        className={cn(
          "field flex items-center gap-2 text-left",
          open && "border-honey shadow-[0_0_0_3px_var(--honey-wash)]",
          disabled && "cursor-default opacity-50",
          className,
        )}
      >
        {current?.icon && <span className="text-ink-2">{current.icon}</span>}
        <span className={cn("min-w-0 flex-1 truncate", !current && "text-ink-3")}>{current?.label ?? placeholder}</span>
        <ChevronDown
          className={cn("h-4 w-4 shrink-0 text-ink-3 transition-transform duration-200 ease-[cubic-bezier(.22,1,.36,1)]", open && "rotate-180 text-honey-text")}
          strokeWidth={1.75}
        />
      </button>
      <Floating open={open} anchor={trigger} onClose={() => setOpen(false)} matchWidth id={`${id}-list`}>
        <OptionList
          role="listbox"
          idPrefix={`${id}-opt`}
          items={options.map((o) => ({ key: o.value, label: o.label, hint: o.hint, icon: o.icon }))}
          active={active}
          selected={selected}
          onActive={setActive}
          onPick={pick}
        />
      </Floating>
    </>
  );
}
