/** Date helpers on plain YYYY-MM-DD strings. No time zone surprises: all maths is done in UTC. */

export function todayIn(timeZone: string, now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

export function hourIn(timeZone: string, now: Date = new Date()): number {
  const h = new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", hour12: false }).format(now);
  return Number(h) % 24;
}

export function localToday(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function toUtc(d: string): Date {
  const [y, m, day] = d.slice(0, 10).split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, day));
}

function fromUtc(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function addDays(d: string, n: number): string {
  const x = toUtc(d);
  x.setUTCDate(x.getUTCDate() + n);
  return fromUtc(x);
}

/** Whole days from a to b (b - a). */
export function diffDays(a: string, b: string): number {
  return Math.round((toUtc(b).getTime() - toUtc(a).getTime()) / 86400000);
}

/** ISO weekday: 1 = Monday ... 7 = Sunday. */
export function weekday(d: string): number {
  const w = toUtc(d).getUTCDay();
  return w === 0 ? 7 : w;
}

export function startOfWeek(d: string): string {
  return addDays(d, 1 - weekday(d));
}

export function daysInMonth(year: number, month1: number): number {
  return new Date(Date.UTC(year, month1, 0)).getUTCDate();
}

/** Next due date for a repeat rule, strictly after `from`. */
export function nextOccurrence(rule: string, from: string): string | null {
  if (rule === "daily") return addDays(from, 1);
  const weekly = /^weekly:([1-7])$/.exec(rule);
  if (weekly) {
    const target = Number(weekly[1]);
    let delta = (target - weekday(from) + 7) % 7;
    if (delta === 0) delta = 7;
    return addDays(from, delta);
  }
  const monthly = /^monthly:(\d{1,2})$/.exec(rule);
  if (monthly) {
    const day = Number(monthly[1]);
    const base = toUtc(from);
    let y = base.getUTCFullYear();
    let m = base.getUTCMonth() + 1;
    if (base.getUTCDate() >= Math.min(day, daysInMonth(y, m))) {
      m += 1;
      if (m > 12) {
        m = 1;
        y += 1;
      }
    }
    const d = Math.min(day, daysInMonth(y, m));
    return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  }
  return null;
}

export function describeRecurrence(rule: string | null | undefined): string | null {
  if (!rule) return null;
  if (rule === "daily") return "Every day";
  const weekly = /^weekly:([1-7])$/.exec(rule);
  if (weekly) return `Every ${["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"][Number(weekly[1]) - 1]}`;
  const monthly = /^monthly:(\d{1,2})$/.exec(rule);
  if (monthly) return `Monthly on day ${monthly[1]}`;
  return rule;
}

export function nowIso(): string {
  return new Date().toISOString();
}
