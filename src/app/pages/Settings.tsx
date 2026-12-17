import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Link, NavLink, useParams } from "react-router";
import { toast } from "sonner";
import { Bell, Check, Compass, Play, Copy, RefreshCw, Sparkles, Terminal, User, UserMinus, Users } from "lucide-react";
import { MEMBER_COLORS, NOTIFICATION_LABELS, NOTIFICATION_TYPES, type Member, type NotificationType } from "@shared/types";
import { api } from "@/lib/api";
import { cn, ago } from "@/lib/utils";
import { applyTheme, type Theme } from "@/lib/theme";
import { useAudit, useMe, useMemberActions } from "@/lib/queries";
import { PageHeader } from "@/components/AppShell";
import { startTour } from "@/components/WelcomeTour";
import { introEnabled, playIntro, setIntroEnabled } from "@/components/Intro";
import { Avatar, Card, ClaudeMark, Pill, Segmented } from "@/components/ui/misc";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent } from "@/components/ui/overlay";

const TABS = [
  { id: "profile", label: "Profile", icon: User },
  { id: "members", label: "Members", icon: Users },
  { id: "notifications", label: "Notifications", icon: Bell },
  { id: "claude", label: "Connect Claude", icon: Sparkles },
] as const;
type TabId = (typeof TABS)[number]["id"];

export default function SettingsPage() {
  const { tab } = useParams();
  const active: TabId = TABS.some((t) => t.id === tab) ? (tab as TabId) : "profile";
  const me = useMe().data;
  if (!me) return null;
  return (
    <div className="flex min-h-full flex-col">
      <PageHeader title="Settings" />
      <div className="mx-auto flex w-full max-w-[960px] flex-col gap-6 px-4 pb-24 pt-5 md:flex-row md:px-6 md:pt-8">
        <nav className="no-scrollbar -mx-1 flex shrink-0 gap-1 overflow-x-auto md:mx-0 md:w-48 md:flex-col">
          {TABS.map((t) => (
            <NavLink
              key={t.id}
              to={`/settings/${t.id}`}
              className={cn(
                "inline-flex h-8 shrink-0 items-center gap-2 rounded-lg px-2.5 text-[13px] font-medium text-muted transition-colors hover:bg-hover hover:text-fg [&_svg]:size-4",
                active === t.id && "bg-active text-fg",
              )}
            >
              <t.icon />
              {t.label}
            </NavLink>
          ))}
        </nav>
        <div className="min-w-0 flex-1 md:max-w-[640px]">
          {active === "profile" ? <Profile member={me.member} /> : null}
          {active === "members" ? <MembersTab me={me.member} members={me.members} /> : null}
          {active === "notifications" ? <Notifications member={me.member} /> : null}
          {active === "claude" ? <ConnectClaude mcpUrl={me.mcpUrl} member={me.member} /> : null}
        </div>
      </div>
    </div>
  );
}

function Section({ title, description, children }: { title: string; description?: ReactNode; children: ReactNode }) {
  return (
    <section className="mb-8">
      <h2 className="text-[14px] font-semibold">{title}</h2>
      {description ? <p className="mt-0.5 text-[13px] text-muted">{description}</p> : null}
      <div className="mt-3">{children}</div>
    </section>
  );
}

function Row({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:gap-6">
      <div className="min-w-0 sm:w-44 sm:shrink-0">
        <p className="text-[13px] font-medium">{label}</p>
        {hint ? <p className="text-[12px] text-muted">{hint}</p> : null}
      </div>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={cn("relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors duration-150", checked ? "bg-accent-ink dark:bg-accent" : "bg-line-strong")}
    >
      <span className={cn("inline-block size-4 rounded-full bg-white shadow-sm transition-transform duration-150 ease-out dark:bg-panel", checked ? "translate-x-[18px]" : "translate-x-0.5")} />
    </button>
  );
}

/* ---------- Profile ---------- */

function Profile({ member }: { member: Member }) {
  const { updateProfile } = useMemberActions();
  const [name, setName] = useState(member.name);
  useEffect(() => setName(member.name), [member.name]);
  const theme = member.prefs.theme ?? "system";
  const saveName = () => {
    const v = name.trim();
    if (v && v !== member.name) updateProfile.mutate({ name: v }, { onSuccess: () => toast.success("Name saved") });
    else setName(member.name);
  };
  return (
    <>
      <Section title="Profile" description="How you appear to the team and to Claude.">
        <Card className="divide-y divide-line px-4">
          <Row label="Name">
            <Input value={name} onChange={(e) => setName(e.target.value)} onBlur={saveName} onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()} className="max-w-xs" />
          </Row>
          <Row label="Email" hint="Used to sign in. Set by your invite.">
            <p className="text-[13px] text-fg-2">{member.email}</p>
          </Row>
          <Row label="Color" hint="Your avatar and marks.">
            <div className="flex flex-wrap items-center gap-2">
              <Avatar member={member} size={28} />
              <span className="mx-1 h-5 w-px bg-line" />
              {MEMBER_COLORS.map((c) => (
                <button
                  key={c}
                  aria-label={`Color ${c}`}
                  onClick={() => updateProfile.mutate({ color: c })}
                  style={{ background: c }}
                  className={cn("inline-flex size-6 items-center justify-center rounded-full ring-offset-2 ring-offset-panel transition-shadow", member.color === c && "ring-2 ring-fg")}
                >
                  {member.color === c ? <Check className="size-3.5 text-[#0c0d0a]" strokeWidth={3} /> : null}
                </button>
              ))}
            </div>
          </Row>
          <Row label="Role">
            <Pill tone={member.role === "owner" ? "accent" : "neutral"}>{member.role === "owner" ? "Owner" : "Member"}</Pill>
          </Row>
        </Card>
      </Section>
      <Section title="Appearance">
        <Card className="px-4">
          <Row label="Theme" hint="System follows your device.">
            <Segmented<Theme>
              value={theme}
              onChange={(t) => {
                applyTheme(t);
                updateProfile.mutate({ prefs: { theme: t } });
              }}
              options={[
                { value: "system", label: "System" },
                { value: "light", label: "Light" },
                { value: "dark", label: "Dark" },
              ]}
            />
          </Row>
        </Card>
      </Section>
      <Section title="Getting started">
        <Card className="px-4">
          <Row label="Welcome tour" hint="A one-minute walk through HQ.">
            <Button size="sm" onClick={startTour}>
              <Compass />
              Take the tour
            </Button>
          </Row>
          <IntroRow />
        </Card>
      </Section>
    </>
  );
}

function IntroRow() {
  const [on, setOn] = useState(introEnabled);
  return (
    <Row label="Intro animation" hint="Plays when you open HQ in a new tab. Click to skip it.">
      <div className="flex items-center gap-3">
        <Button size="sm" variant="ghost" onClick={playIntro}>
          <Play />
          Play
        </Button>
        <Switch
          checked={on}
          onChange={(v) => {
            setIntroEnabled(v);
            setOn(v);
          }}
          label="Play the intro when HQ opens"
        />
      </div>
    </Row>
  );
}

/* ---------- Members ---------- */

function MembersTab({ me, members }: { me: Member; members: Member[] }) {
  const accessSync = useMe().data?.accessSync ?? false;
  const isOwner = me.role === "owner";
  const { invite, remove } = useMemberActions();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [removing, setRemoving] = useState<Member | null>(null);
  const [syncing, setSyncing] = useState(false);
  const active = members.filter((m) => !m.archivedAt);
  const removed = members.filter((m) => m.archivedAt);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !email.trim()) return;
    invite.mutate(
      { name: name.trim(), email: email.trim() },
      {
        onSuccess: () => {
          setName("");
          setEmail("");
        },
      },
    );
  };

  const sync = async () => {
    setSyncing(true);
    try {
      const r = await api.post<{ synced: boolean; reason?: string }>("/members/sync-access");
      if (r.synced) toast.success("Access policy is up to date");
      else toast.error("Access policy not synced", { description: r.reason });
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setSyncing(false);
    }
  };

  return (
    <>
      <Section title="Members" description={`${active.length} people can sign in to HQ.`}>
        <Card className="divide-y divide-line">
          {active.map((m) => (
            <div key={m.id} className="flex items-center gap-3 px-4 py-2.5">
              <Avatar member={m} size={28} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13.5px] font-medium">
                  {m.name}
                  {m.id === me.id ? <span className="ml-1.5 text-[12px] font-normal text-faint">you</span> : null}
                </p>
                <p className="truncate text-[12px] text-muted">{m.email}</p>
              </div>
              <Pill tone={m.role === "owner" ? "accent" : "outline"}>{m.role === "owner" ? "Owner" : "Member"}</Pill>
              {isOwner && m.id !== me.id ? (
                <Button size="icon-sm" variant="ghost" aria-label={`Remove ${m.name}`} onClick={() => setRemoving(m)}>
                  <UserMinus />
                </Button>
              ) : (
                <span className="w-6" />
              )}
            </div>
          ))}
        </Card>
        {removed.length ? (
          <p className="mt-2 px-1 text-[12px] text-faint">
            Removed: {removed.map((m) => m.name).join(", ")}. Their tasks and history stay in HQ.
          </p>
        ) : null}
      </Section>

      {isOwner ? (
        <Section title="Invite someone" description="They sign in with a one-time code sent to this email.">
          <Card className="p-4">
            <form onSubmit={submit} className="flex flex-col gap-2 sm:flex-row">
              <Input placeholder="Name" value={name} onChange={(e) => setName(e.target.value)} className="sm:w-40" />
              <Input placeholder="name@play-brief.com" type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="flex-1" />
              <Button type="submit" variant="primary" disabled={invite.isPending || !name.trim() || !email.trim()}>
                Invite
              </Button>
            </form>
          </Card>
          {accessSync ? (
            <div className="mt-3 flex items-center gap-2 px-1 text-[12px] text-muted">
              <span>The Access policy updates on every invite and removal.</span>
              <button onClick={sync} disabled={syncing} className="inline-flex items-center gap-1 font-medium text-fg-2 hover:text-fg disabled:opacity-50">
                <RefreshCw className={cn("size-3", syncing && "animate-spin")} />
                Sync now
              </button>
            </div>
          ) : null}
        </Section>
      ) : (
        <p className="px-1 text-[12.5px] text-muted">Only owners can invite or remove people.</p>
      )}

      <Dialog open={!!removing} onOpenChange={(o) => !o && setRemoving(null)}>
        <DialogContent title={`Remove ${removing?.name ?? ""}?`} description="They lose access to HQ and their Claude connection stops working. Their tasks and history stay.">
          <div className="flex justify-end gap-2 p-5 pt-4">
            <DialogClose asChild>
              <Button>Cancel</Button>
            </DialogClose>
            <Button
              variant="danger"
              disabled={remove.isPending}
              onClick={() => removing && remove.mutate(removing.id, { onSuccess: () => setRemoving(null) })}
            >
              Remove
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

/* ---------- Notifications ---------- */

function Notifications({ member }: { member: Member }) {
  const { updateProfile } = useMemberActions();
  const supported = typeof window !== "undefined" && "Notification" in window;
  const [permission, setPermission] = useState<NotificationPermission | "unsupported">(supported ? Notification.permission : "unsupported");
  const muted = new Set(member.prefs.muted ?? []);
  const browserOn = !!member.prefs.browserNotifications && permission === "granted";

  const toggleBrowser = async (on: boolean) => {
    if (on && permission !== "granted") {
      const p = await Notification.requestPermission();
      setPermission(p);
      if (p !== "granted") return toast.error("Notifications are blocked in this browser", { description: "Allow them in the site settings, then try again." });
    }
    updateProfile.mutate({ prefs: { browserNotifications: on } });
  };
  const toggleType = (t: NotificationType, on: boolean) => {
    const next = new Set(muted);
    if (on) next.delete(t);
    else next.add(t);
    updateProfile.mutate({ prefs: { muted: [...next] } });
  };

  return (
    <>
      <Section title="Browser notifications" description="Pop-ups when HQ is open in a background tab. The bell always shows everything.">
        <Card className="px-4">
          <Row label="Show pop-ups" hint={permission === "denied" ? "Blocked in this browser. Allow notifications in the site settings." : permission === "unsupported" ? "Not supported in this browser." : undefined}>
            <Switch checked={browserOn} onChange={toggleBrowser} label="Browser notifications" />
          </Row>
        </Card>
      </Section>
      <Section title="Notify me when" description="Reminders run every hour from 8:00, Berlin time.">
        <Card className="divide-y divide-line px-4">
          {NOTIFICATION_TYPES.map((t) => (
            <div key={t} className="flex items-center gap-3 py-2.5">
              <p className="min-w-0 flex-1 text-[13px]">{NOTIFICATION_LABELS[t]}</p>
              <Switch checked={!muted.has(t)} onChange={(on) => toggleType(t, on)} label={NOTIFICATION_LABELS[t]} />
            </div>
          ))}
        </Card>
      </Section>
    </>
  );
}

/* ---------- Connect Claude ---------- */

function CopyField({ value }: { value: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    await navigator.clipboard.writeText(value);
    setCopied(true);
    setTimeout(() => setCopied(false), 1400);
  };
  return (
    <div className="flex h-10 items-center gap-2 rounded-xl border border-line bg-subtle pl-3 pr-1">
      <code className="min-w-0 flex-1 truncate font-mono text-[13px]">{value}</code>
      <Button size="sm" variant={copied ? "secondary" : "primary"} onClick={copy}>
        {copied ? <Check /> : <Copy />}
        {copied ? "Copied" : "Copy"}
      </Button>
    </div>
  );
}

function Step({ n, children }: { n: number; children: ReactNode }) {
  return (
    <li className="flex gap-3">
      <span className="tnum mt-px inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-fg text-[11px] font-semibold text-bg">{n}</span>
      <div className="min-w-0 flex-1 text-[13.5px] leading-relaxed text-fg-2">{children}</div>
    </li>
  );
}

function ConnectClaude({ mcpUrl, member }: { mcpUrl: string; member: Member }) {
  const last = useAudit({ member: member.id, limit: 1 }).data?.[0];
  const prompts = ["What's on my plate today?", "Create a task for Zaid to send the Storck deck on Friday", "Move the Alpenmilch deal to Pitch sent", "Log a call with Storck: they liked the concept, follow up next week"];
  return (
    <>
      <Card className="mb-8 overflow-hidden">
        <div className="flex items-start gap-3 p-4">
          <ClaudeMark size={32} />
          <div className="min-w-0 flex-1">
            <h2 className="text-[15px] font-semibold">Use HQ from Claude</h2>
            <p className="mt-0.5 text-[13px] text-muted">
              Add HQ as a connector in your own Claude account. Claude then works with your permissions: it can read and change tasks, deals, clients, projects and content. Every action shows up in{" "}
              <Link to="/ai" className="font-medium text-fg underline underline-offset-4">
                AI activity
              </Link>{" "}
              and can be undone.
            </p>
          </div>
        </div>
        <div className="border-t border-line bg-subtle/50 px-4 py-2.5 text-[12.5px] text-muted">
          {last ? (
            <span className="inline-flex items-center gap-1.5">
              <span className="size-1.5 rounded-full bg-ok" />
              Last Claude action from your account {ago(last.createdAt)}: {last.summary}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5">
              <span className="size-1.5 rounded-full bg-line-strong" />
              No Claude actions from your account yet.
            </span>
          )}
        </div>
      </Card>

      <Section title="Connector URL">
        <CopyField value={mcpUrl} />
      </Section>

      <Section title="Add it on claude.ai" description="Works in the Claude apps for web, desktop and mobile once added.">
        <ol className="space-y-3">
          <Step n={1}>
            Open <span className="font-medium text-fg">claude.ai</span>, go to <span className="font-medium text-fg">Settings &gt; Connectors</span> and choose{" "}
            <span className="font-medium text-fg">Add custom connector</span>.
          </Step>
          <Step n={2}>
            Name it <span className="font-medium text-fg">playbrief HQ</span> and paste the URL above. Leave the advanced settings empty.
          </Step>
          <Step n={3}>
            Click <span className="font-medium text-fg">Connect</span>. Sign in with your play-brief email ({member.email}) and approve the request on the HQ screen.
          </Step>
          <Step n={4}>
            In a chat, turn on <span className="font-medium text-fg">playbrief HQ</span> in the tools menu. Then just ask.
          </Step>
        </ol>
      </Section>

      <Section title="Try asking">
        <div className="flex flex-wrap gap-2">
          {prompts.map((p) => (
            <span key={p} className="rounded-full border border-line px-3 py-1 text-[12.5px] text-fg-2">
              {p}
            </span>
          ))}
        </div>
        <p className="mt-3 text-[12.5px] text-muted">
          Built-in prompts: <span className="font-mono text-[12px]">daily_standup</span>, <span className="font-mono text-[12px]">prep_call</span> and{" "}
          <span className="font-mono text-[12px]">log_call</span>.
        </p>
      </Section>

      <Section title="Claude Code" description="Same connector, from the terminal.">
        <div className="flex items-center gap-2 rounded-xl border border-line bg-subtle px-3 py-2.5">
          <Terminal className="size-4 shrink-0 text-muted" />
          <code className="min-w-0 flex-1 overflow-x-auto whitespace-nowrap font-mono text-[12.5px]">claude mcp add --transport http playbrief-hq {mcpUrl}</code>
        </div>
      </Section>

      <p className="px-1 text-[12px] text-faint">
        Claude never deletes anything. It can only archive, and anyone on the team can undo that in AI activity.
      </p>
    </>
  );
}
