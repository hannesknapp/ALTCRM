import { useState, type ReactNode } from "react";
import { Command } from "cmdk";
import { Check } from "lucide-react";
import { cn } from "@/lib/utils";
import { Popover, PopoverContent, PopoverTrigger } from "./overlay";

export interface ComboOption {
  value: string;
  label: string;
  icon?: ReactNode;
  hint?: string;
  keywords?: string[];
}

/** Searchable picker in a popover. Used for owners, companies, stages, statuses and more. */
export function Combo({
  value,
  options,
  onChange,
  children,
  placeholder = "Search...",
  emptyLabel,
  align = "start",
  width = 240,
  onCreate,
}: {
  value: string | null | undefined;
  options: ComboOption[];
  onChange: (v: string | null) => void;
  children: ReactNode;
  placeholder?: string;
  emptyLabel?: string;
  align?: "start" | "end" | "center";
  width?: number;
  onCreate?: (label: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const pick = (v: string | null) => {
    onChange(v);
    setOpen(false);
    setQ("");
  };
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>{children}</PopoverTrigger>
      <PopoverContent align={align} style={{ width }} className="p-0" onClick={(e) => e.stopPropagation()}>
        <Command loop>
          {options.length > 6 || onCreate ? (
            <Command.Input
              autoFocus
              value={q}
              onValueChange={setQ}
              placeholder={placeholder}
              className="h-9 w-full border-b border-line bg-transparent px-3 text-[13px] outline-none placeholder:text-faint"
            />
          ) : null}
          <Command.List className="max-h-72 overflow-y-auto p-1">
            <Command.Empty className="px-2 py-3 text-[12.5px] text-muted">
              {onCreate && q.trim() ? (
                <button className="w-full rounded-lg px-2 py-1.5 text-left hover:bg-hover" onClick={() => (onCreate(q.trim()), setOpen(false), setQ(""))}>
                  Create “{q.trim()}”
                </button>
              ) : (
                "No match"
              )}
            </Command.Empty>
            {emptyLabel ? (
              <Item selected={!value} onSelect={() => pick(null)} label={emptyLabel} keywords={["none", "clear"]} />
            ) : null}
            {options.map((o) => (
              <Item key={o.value} selected={value === o.value} onSelect={() => pick(o.value)} label={o.label} icon={o.icon} hint={o.hint} keywords={o.keywords} />
            ))}
            {onCreate && q.trim() && options.some((o) => o.label.toLowerCase().includes(q.toLowerCase())) ? (
              <Command.Item
                value={`__create ${q}`}
                onSelect={() => (onCreate(q.trim()), setOpen(false), setQ(""))}
                className="flex h-8 cursor-default items-center gap-2 rounded-lg px-2 text-muted data-[selected=true]:bg-hover"
              >
                Create “{q.trim()}”
              </Command.Item>
            ) : null}
          </Command.List>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

function Item({ selected, onSelect, label, icon, hint, keywords }: { selected: boolean; onSelect: () => void; label: string; icon?: ReactNode; hint?: string; keywords?: string[] }) {
  return (
    <Command.Item
      value={`${label} ${hint ?? ""}`}
      keywords={keywords}
      onSelect={onSelect}
      className="flex h-8 cursor-default select-none items-center gap-2 rounded-lg px-2 outline-none data-[selected=true]:bg-hover [&_svg]:size-4"
    >
      {icon}
      <span className="flex-1 truncate">{label}</span>
      {hint ? <span className="text-[12px] text-faint">{hint}</span> : null}
      <Check className={cn("text-fg", selected ? "opacity-100" : "opacity-0")} />
    </Command.Item>
  );
}
