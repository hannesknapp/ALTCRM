import { useMemo, useState, type ReactNode } from "react";
import * as chrono from "chrono-node/en";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { addDays, daysInMonth, localToday, weekday } from "@shared/dates";
import { cn, dueLabel } from "@/lib/utils";
import { Popover, PopoverContent, PopoverTrigger } from "./overlay";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

export function DatePicker({ value, onChange, children, align = "start", allowClear = true }: { value: string | null | undefined; onChange: (v: string | null) => void; children: ReactNode; align?: "start" | "end"; allowClear?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>{children}</PopoverTrigger>
      <PopoverContent align={align} className="w-[260px] p-0" onClick={(e) => e.stopPropagation()}>
        <Calendar
          value={value ?? null}
          allowClear={allowClear}
          onPick={(v) => {
            onChange(v);
            setOpen(false);
          }}
        />
      </PopoverContent>
    </Popover>
  );
}

function Calendar({ value, onPick, allowClear }: { value: string | null; onPick: (v: string | null) => void; allowClear: boolean }) {
  const today = localToday();
  const [cursor, setCursor] = useState(() => (value ?? today).slice(0, 7));
  const [text, setText] = useState("");
  const parsed = useMemo(() => {
    if (!text.trim()) return null;
    const d = chrono.parseDate(text, new Date(), { forwardDate: true });
    return d ? localToday(d) : null;
  }, [text]);
  const [y, m] = cursor.split("-").map(Number);
  const first = `${cursor}-01`;
  const lead = weekday(first) - 1;
  const total = daysInMonth(y, m);
  const cells: (string | null)[] = [...Array(lead).fill(null), ...Array.from({ length: total }, (_, i) => `${cursor}-${String(i + 1).padStart(2, "0")}`)];
  const shift = (n: number) => {
    const d = new Date(Date.UTC(y, m - 1 + n, 1));
    setCursor(d.toISOString().slice(0, 7));
  };
  const nextMonday = addDays(today, ((8 - weekday(today)) % 7) || 7);
  const quick = [
    { label: "Today", v: today },
    { label: "Tomorrow", v: addDays(today, 1) },
    { label: "Next Monday", v: nextMonday },
    { label: "In a week", v: addDays(today, 7) },
  ];
  return (
    <div>
      <input
        autoFocus
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && parsed) onPick(parsed);
        }}
        placeholder="Type a date: fri, dec 24, in 3 days"
        className="h-9 w-full border-b border-line bg-transparent px-3 text-[13px] outline-none placeholder:text-faint"
      />
      {parsed ? (
        <button onClick={() => onPick(parsed)} className="m-1 flex h-8 w-[calc(100%-8px)] items-center justify-between rounded-lg bg-hover px-2 text-[13px]">
          <span>{dueLabel(parsed)}</span>
          <span className="text-faint">{parsed}</span>
        </button>
      ) : (
        <div className="grid grid-cols-2 gap-0.5 p-1">
          {quick.map((q) => (
            <button key={q.label} onClick={() => onPick(q.v)} className={cn("flex h-7 items-center justify-between rounded-md px-2 text-[12.5px] hover:bg-hover", value === q.v && "bg-hover font-medium")}>
              {q.label}
              <span className="text-[11px] text-faint">{dueLabel(q.v).slice(0, 3)}</span>
            </button>
          ))}
        </div>
      )}
      <div className="border-t border-line px-2 pb-2 pt-1.5">
        <div className="mb-1 flex items-center justify-between px-1">
          <span className="text-[12.5px] font-medium">
            {MONTHS[m - 1]} <span className="text-muted">{y}</span>
          </span>
          <div className="flex">
            <button aria-label="Previous month" onClick={() => shift(-1)} className="flex size-6 items-center justify-center rounded-md text-muted hover:bg-hover hover:text-fg">
              <ChevronLeft className="size-3.5" />
            </button>
            <button aria-label="Next month" onClick={() => shift(1)} className="flex size-6 items-center justify-center rounded-md text-muted hover:bg-hover hover:text-fg">
              <ChevronRight className="size-3.5" />
            </button>
          </div>
        </div>
        <div className="grid grid-cols-7 text-center text-[10.5px] font-medium text-faint">
          {["M", "T", "W", "T", "F", "S", "S"].map((d, i) => (
            <span key={i} className="py-1">
              {d}
            </span>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-y-0.5">
          {cells.map((d, i) =>
            d ? (
              <button
                key={d}
                onClick={() => onPick(d)}
                className={cn(
                  "tnum mx-auto flex size-8 items-center justify-center rounded-lg text-[12.5px] hover:bg-hover",
                  d === today && "font-semibold text-accent-ink underline decoration-2 underline-offset-4",
                  d === value && "bg-fg !text-bg no-underline hover:bg-fg",
                  d < today && d !== value && "text-faint",
                )}
              >
                {Number(d.slice(8))}
              </button>
            ) : (
              <span key={`e${i}`} />
            ),
          )}
        </div>
        {allowClear && value ? (
          <button onClick={() => onPick(null)} className="mt-1 h-7 w-full rounded-md text-[12.5px] text-muted hover:bg-hover hover:text-fg">
            Clear date
          </button>
        ) : null}
      </div>
    </div>
  );
}
