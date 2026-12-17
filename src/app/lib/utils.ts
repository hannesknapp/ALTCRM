import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import { addDays, diffDays, localToday, startOfWeek } from "@shared/dates";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export const today = () => localToday();

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function parts(d: string) {
  const [y, m, day] = d.slice(0, 10).split("-").map(Number);
  const wd = new Date(Date.UTC(y, m - 1, day)).getUTCDay();
  return { y, m, day, wd: wd === 0 ? 6 : wd - 1 };
}

/** "Today", "Tomorrow", "Fri", "Dec 23", "Jan 4, 2028". */
export function dueLabel(d: string | null | undefined, ref = today()): string {
  if (!d) return "";
  const n = diffDays(ref, d);
  if (n === 0) return "Today";
  if (n === 1) return "Tomorrow";
  if (n === -1) return "Yesterday";
  const p = parts(d);
  if (n > 1 && n < 7) return WEEKDAYS[p.wd];
  const sameYear = p.y === parts(ref).y;
  return `${MONTHS[p.m - 1]} ${p.day}${sameYear ? "" : `, ${p.y}`}`;
}

export function longDate(d: string) {
  const p = parts(d);
  return `${["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"][p.wd]}, ${MONTHS[p.m - 1]} ${p.day}`;
}

export function shortDate(d: string | null | undefined) {
  if (!d) return "";
  const p = parts(d);
  return `${MONTHS[p.m - 1]} ${p.day}${p.y !== parts(today()).y ? `, ${p.y}` : ""}`;
}

/** "just now", "5m", "3h", "Yesterday", "Dec 12". */
export function ago(iso: string | null | undefined) {
  if (!iso) return "";
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 45) return "just now";
  if (s < 3600) return `${Math.round(s / 60)}m ago`;
  if (s < 86400) return `${Math.round(s / 3600)}h ago`;
  const local = localToday(new Date(iso));
  const n = diffDays(local, today());
  if (n === 1) return "Yesterday";
  if (n < 7) return `${n}d ago`;
  return shortDate(local);
}

export function timeOf(iso: string) {
  return new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

export function isOverdue(d: string | null | undefined, ref = today()) {
  return !!d && d < ref;
}

export function initials(name: string) {
  const p = name.trim().split(/\s+/);
  return ((p[0]?.[0] ?? "") + (p.length > 1 ? (p[p.length - 1][0] ?? "") : "")).toUpperCase();
}

export const firstName = (name: string | null | undefined) => (name ?? "").split(" ")[0];

export function greeting(d = new Date()) {
  const h = d.getHours();
  if (h < 5) return "Good night";
  if (h < 12) return "Good morning";
  if (h < 18) return "Good afternoon";
  return "Good evening";
}

export { addDays, diffDays, startOfWeek };

export function pluralize(n: number, one: string, many = `${one}s`) {
  return `${n} ${n === 1 ? one : many}`;
}

export function formatBytes(n: number | null | undefined) {
  if (!n) return "";
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

export const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);
export const modKey = isMac ? "⌘" : "Ctrl";
