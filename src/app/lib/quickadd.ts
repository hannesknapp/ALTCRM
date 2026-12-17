import * as chrono from "chrono-node/en";
import { localToday } from "@shared/dates";
import type { Member } from "@shared/types";

export interface QuickAddResult {
  title: string;
  dueDate?: string;
  ownerId?: string;
  companyId?: string;
  priority?: "high";
  chips: { kind: "date" | "owner" | "company" | "priority"; label: string; id?: string }[];
}

const norm = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]/g, "");

/**
 * "Send Storck deck friday @Zaid #Storck !high"
 *   → title "Send Storck deck", due Friday, owner Zaid, company Storck, priority high.
 */
export function parseQuickAdd(input: string, ctx: { members: Member[]; companies: { id: string; name: string }[]; now?: Date }): QuickAddResult {
  let text = ` ${input} `;
  const out: QuickAddResult = { title: "", chips: [] };

  text = text.replace(/\s!(high|h|1|!)?(?=\s)/gi, () => {
    out.priority = "high";
    return " ";
  });
  if (out.priority) out.chips.push({ kind: "priority", label: "High priority" });

  text = text.replace(/\s@([\p{L}][\p{L}\-.]*)(?=\s)/gu, (whole, name: string) => {
    const n = norm(name);
    const m = ctx.members.find((x) => !x.archivedAt && norm(x.name.split(" ")[0]).startsWith(n)) ?? ctx.members.find((x) => !x.archivedAt && norm(x.name).startsWith(n));
    if (!m) return whole;
    out.ownerId = m.id;
    out.chips.push({ kind: "owner", label: m.name.split(" ")[0], id: m.id });
    return " ";
  });

  text = text.replace(/\s#(?:"([^"]+)"|([\p{L}\d][\p{L}\d\-.&]*))(?=\s)/gu, (whole, quoted: string | undefined, bare: string | undefined) => {
    const n = norm(quoted ?? bare ?? "");
    if (!n) return whole;
    const c =
      ctx.companies.find((x) => norm(x.name) === n) ??
      ctx.companies.find((x) => norm(x.name).startsWith(n)) ??
      ctx.companies.find((x) => x.name.split(/\s+/).some((w) => norm(w).startsWith(n)));
    if (!c) return whole;
    out.companyId = c.id;
    out.chips.push({ kind: "company", label: c.name, id: c.id });
    return " ";
  });

  const ref = ctx.now ?? new Date();
  const results = chrono.parse(text, ref, { forwardDate: true });
  const hit = results.find((r) => r.text.trim().length > 1);
  if (hit) {
    out.dueDate = localToday(hit.start.date());
    text = text.slice(0, hit.index) + " " + text.slice(hit.index + hit.text.length);
    out.chips.unshift({ kind: "date", label: hit.text.trim() });
  }

  out.title = text.replace(/\s+/g, " ").trim();
  return out;
}
