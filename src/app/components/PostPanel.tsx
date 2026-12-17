import { useEffect, useState, type ReactNode } from "react";
import { useSearchParams } from "react-router";
import { Archive, Calendar, Check, Clock, Copy, ExternalLink, Link2, MoreHorizontal, Plus, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import type { ContentPost, ContentStatus, Platform } from "@shared/types";
import { CONTENT_STATUSES, PLATFORMS } from "@shared/types";
import { cn, dueLabel } from "@/lib/utils";
import { useContent, useContentActions, useHardDelete, useMe } from "@/lib/queries";
import { Dialog, DialogClose, DialogContent, Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger, Sheet, SheetClose } from "./ui/overlay";
import { Spinner } from "./ui/misc";
import { Input, Textarea } from "./ui/input";
import { Button } from "./ui/button";
import { Combo } from "./ui/combo";
import { DatePicker } from "./ui/date-picker";
import { FieldButton, MemberField, PropRow } from "./fields";
import { History } from "./Timeline";

/* ---------- Shared bits for the Content page ---------- */

export const PLATFORM_COLOR: Record<Platform, string> = {
  LinkedIn: "#0a66c2",
  Instagram: "#e1306c",
  TikTok: "#25f4ee",
  X: "var(--fg)",
  Other: "var(--muted)",
};

/** Character limits per platform, used for the counter under the copy. */
export const PLATFORM_LIMIT: Partial<Record<Platform, number>> = { LinkedIn: 3000, Instagram: 2200, TikTok: 4000, X: 280 };

export const STATUS_LABEL: Record<ContentStatus, string> = { idea: "Idea", drafting: "Drafting", scheduled: "Scheduled", posted: "Posted" };

export function PlatformDot({ platform, className }: { platform: Platform; className?: string }) {
  return <span aria-hidden className={cn("inline-block size-2 shrink-0 rounded-full", className)} style={{ background: PLATFORM_COLOR[platform] }} />;
}

/** Status glyph: dashed ring for ideas, half ring while drafting, ring with dot when scheduled, filled check when posted. */
export function StatusIcon({ status, size = 14, className }: { status: ContentStatus; size?: number; className?: string }) {
  if (status === "posted")
    return (
      <svg width={size} height={size} viewBox="0 0 16 16" className={cn("shrink-0", className)} aria-hidden>
        <circle cx="8" cy="8" r="7" className="fill-fg-2" />
        <path d="M5 8.3 7.1 10.3 11 6" fill="none" className="stroke-panel" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" className={cn("shrink-0 text-muted", className)} aria-hidden>
      <circle cx="8" cy="8" r="6.25" fill="none" stroke="currentColor" strokeWidth="1.5" strokeDasharray={status === "idea" ? "2 2.2" : undefined} />
      {status === "drafting" ? <path d="M8 3.5a4.5 4.5 0 0 1 0 9z" fill="currentColor" /> : null}
      {status === "scheduled" ? <circle cx="8" cy="8" r="2.6" fill="currentColor" /> : null}
    </svg>
  );
}

/** "09:30" for a publishAt with a time part, otherwise null. */
export function postTime(publishAt: string | null | undefined) {
  return publishAt && publishAt.length > 10 ? publishAt.slice(11, 16) : null;
}

/** Opens a post in the side panel by setting ?post=id. */
export function useOpenPost() {
  const [params, setParams] = useSearchParams();
  return (id: string) => {
    const next = new URLSearchParams(params);
    next.delete("task");
    next.delete("deal");
    next.set("post", id);
    setParams(next);
  };
}

function PlatformPicker({ value, onChange, children }: { value: Platform; onChange: (p: Platform) => void; children: ReactNode }) {
  return (
    <Combo value={value} onChange={(v) => v && onChange(v as Platform)} width={190} options={PLATFORMS.map((p) => ({ value: p, label: p, icon: <PlatformDot platform={p} /> }))}>
      {children}
    </Combo>
  );
}

function StatusPicker({ value, onChange, children }: { value: ContentStatus; onChange: (s: ContentStatus) => void; children: ReactNode }) {
  return (
    <Combo
      value={value}
      onChange={(v) => v && onChange(v as ContentStatus)}
      width={190}
      options={CONTENT_STATUSES.map((s) => ({ value: s, label: STATUS_LABEL[s], icon: <StatusIcon status={s} /> }))}
    >
      {children}
    </Combo>
  );
}

/** Date plus optional time, stored as YYYY-MM-DD or YYYY-MM-DDTHH:mm (Berlin wall time). */
function PublishField({ value, onChange }: { value: string | null; onChange: (v: string | null) => void }) {
  const date = value?.slice(0, 10) ?? null;
  const time = postTime(value);
  const [t, setT] = useState(time ?? "");
  useEffect(() => setT(time ?? ""), [time]);
  return (
    <div className="flex items-center gap-1">
      <DatePicker value={date} onChange={(d) => onChange(d ? (time ? `${d}T${time}` : d) : null)}>
        <FieldButton icon={<Calendar />} placeholder="Not scheduled">
          {date ? dueLabel(date) : undefined}
        </FieldButton>
      </DatePicker>
      {date ? (
        <label className="flex h-7 items-center gap-1.5 rounded-lg px-2 text-[13px] text-fg-2 hover:bg-hover">
          <Clock className="size-3.5 text-muted" />
          <input
            type="time"
            value={t}
            onChange={(e) => setT(e.target.value)}
            onBlur={() => {
              if (t === (time ?? "")) return;
              onChange(t ? `${date}T${t}` : date);
            }}
            onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
            aria-label="Time"
            className={cn("tnum w-[68px] bg-transparent outline-none [&::-webkit-calendar-picker-indicator]:hidden", !t && "text-faint")}
          />
        </label>
      ) : null}
    </div>
  );
}

/* ---------- Panel ---------- */

export function PostPanel({ id, onClose }: { id: string | null; onClose: () => void }) {
  const content = useContent();
  // Keep showing the last post while the sheet animates out after the URL param is cleared.
  const [lastId, setLastId] = useState(id);
  useEffect(() => {
    if (id) setLastId(id);
  }, [id]);
  const post = content.data?.find((p) => p.id === (id ?? lastId));
  return (
    <Sheet open={!!id} onOpenChange={(o) => !o && onClose()} title={post?.title ?? "Post"} width={540}>
      {post ? (
        <PostBody post={post} onClose={onClose} />
      ) : (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center">
          {content.isLoading ? (
            <Spinner />
          ) : (
            <>
              <p className="text-[13px] text-muted">This post is archived or no longer exists.</p>
              <button onClick={onClose} className="text-[13px] font-medium underline underline-offset-4">
                Close
              </button>
            </>
          )}
        </div>
      )}
    </Sheet>
  );
}

function PostBody({ post, onClose }: { post: ContentPost; onClose: () => void }) {
  const { update, archive } = useContentActions();
  const del = useHardDelete();
  const me = useMe().data?.member;
  const [title, setTitle] = useState(post.title);
  const [copy, setCopy] = useState(post.copy ?? "");
  const [postedUrl, setPostedUrl] = useState(post.postedUrl ?? "");
  const [asset, setAsset] = useState("");
  useEffect(() => setTitle(post.title), [post.title]);
  useEffect(() => setCopy(post.copy ?? ""), [post.copy]);
  useEffect(() => setPostedUrl(post.postedUrl ?? ""), [post.postedUrl]);

  const save = (patch: Parameters<typeof update.mutate>[0]["patch"]) => update.mutate({ id: post.id, patch });
  const limit = PLATFORM_LIMIT[post.platform];
  const len = copy.length;
  const addAsset = () => {
    const v = asset.trim();
    if (!v) return;
    const url = /^[a-z]+:\/\//i.test(v) ? v : `https://${v}`;
    save({ assetLinks: [...post.assetLinks, url] });
    setAsset("");
  };

  return (
    <>
      <div className="flex h-12 shrink-0 items-center gap-2 border-b border-line px-3">
        <PlatformDot platform={post.platform} />
        <span className="text-[12.5px] font-medium text-muted">{post.platform} post</span>
        <div className="ml-auto flex items-center gap-0.5">
          {post.status !== "posted" ? (
            <Button size="xs" variant="ghost" onClick={() => save({ status: "posted" })} className="mr-1">
              <Check />
              Mark posted
            </Button>
          ) : null}
          <Menu>
            <MenuTrigger asChild>
              <button aria-label="More" className="flex size-7 items-center justify-center rounded-lg text-muted hover:bg-hover hover:text-fg">
                <MoreHorizontal className="size-4" />
              </button>
            </MenuTrigger>
            <MenuContent align="end">
              <MenuItem
                onSelect={() => {
                  navigator.clipboard.writeText(`${location.origin}/content?post=${post.id}`);
                  toast.success("Link copied");
                }}
              >
                <Link2 />
                Copy link
              </MenuItem>
              {copy ? (
                <MenuItem
                  onSelect={() => {
                    navigator.clipboard.writeText(copy);
                    toast.success("Post text copied");
                  }}
                >
                  <Copy />
                  Copy post text
                </MenuItem>
              ) : null}
              <MenuItem
                onSelect={() => {
                  archive.mutate(post.id);
                  onClose();
                  toast.success("Post archived");
                }}
              >
                <Archive />
                Archive
              </MenuItem>
              {me?.role === "owner" ? (
                <>
                  <MenuSeparator />
                  <MenuItem
                    danger
                    onSelect={() => {
                      if (confirm(`Delete "${post.title}" for good? This cannot be undone.`)) {
                        del.mutate({ collection: "content", id: post.id });
                        onClose();
                      }
                    }}
                  >
                    <Trash2 />
                    Delete for good
                  </MenuItem>
                </>
              ) : null}
            </MenuContent>
          </Menu>
          <SheetClose asChild>
            <button aria-label="Close" className="flex size-7 items-center justify-center rounded-lg text-muted hover:bg-hover hover:text-fg">
              <X className="size-4" />
            </button>
          </SheetClose>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto">
        <div className="px-5 pt-5">
          <textarea
            value={title}
            rows={1}
            onChange={(e) => setTitle(e.target.value)}
            onBlur={() => title.trim() && title !== post.title && save({ title: title.trim() })}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                (e.target as HTMLTextAreaElement).blur();
              }
            }}
            className="field-sizing-content w-full resize-none bg-transparent text-[19px] font-semibold leading-snug outline-none"
          />
        </div>

        <div className="flex flex-col gap-0.5 px-5 py-4">
          <PropRow label="Status">
            <StatusPicker value={post.status} onChange={(s) => save({ status: s })}>
              <FieldButton icon={<StatusIcon status={post.status} />}>{STATUS_LABEL[post.status]}</FieldButton>
            </StatusPicker>
          </PropRow>
          <PropRow label="Platform">
            <PlatformPicker value={post.platform} onChange={(p) => save({ platform: p })}>
              <FieldButton icon={<PlatformDot platform={post.platform} />}>{post.platform}</FieldButton>
            </PlatformPicker>
          </PropRow>
          <PropRow label="Publish">
            <PublishField value={post.publishAt} onChange={(v) => save({ publishAt: v })} />
          </PropRow>
          <PropRow label="Owner">
            <MemberField value={post.ownerId} onChange={(v) => save({ ownerId: v })} />
          </PropRow>
        </div>

        <section className="border-t border-line px-5 py-4">
          <div className="mb-2 flex items-center">
            <h4 className="text-[11.5px] font-semibold uppercase tracking-[0.06em] text-faint">Copy</h4>
            <span
              className={cn(
                "tnum ml-auto text-[11.5px] text-faint",
                limit && len > limit * 0.9 && "text-warn-ink",
                limit && len > limit && "font-medium text-danger-ink",
              )}
            >
              {limit ? `${len.toLocaleString("en")} / ${limit.toLocaleString("en")}` : `${len.toLocaleString("en")} characters`}
            </span>
          </div>
          <Textarea
            value={copy}
            minRows={6}
            onChange={(e) => setCopy(e.target.value)}
            onBlur={() => copy !== (post.copy ?? "") && save({ copy: copy.trim() ? copy : null })}
            placeholder="Write the post. Hook first, one idea, a clear ending."
            className="text-[13.5px]"
          />
        </section>

        <section className="border-t border-line px-5 py-4">
          <h4 className="mb-2 text-[11.5px] font-semibold uppercase tracking-[0.06em] text-faint">Assets</h4>
          <div className="flex flex-col">
            {post.assetLinks.map((url, i) => (
              <div key={`${url}-${i}`} className="group flex h-8 items-center gap-2 rounded-lg px-2 hover:bg-hover">
                <Link2 className="size-3.5 shrink-0 text-muted" />
                <a href={url} target="_blank" rel="noreferrer" className="min-w-0 flex-1 truncate text-[13px] text-fg-2 hover:text-fg hover:underline">
                  {url.replace(/^https?:\/\/(www\.)?/, "")}
                </a>
                <button
                  aria-label="Remove link"
                  onClick={() => save({ assetLinks: post.assetLinks.filter((_, j) => j !== i) })}
                  className="flex size-6 items-center justify-center rounded-md text-faint opacity-0 hover:bg-active hover:text-fg group-hover:opacity-100 focus-visible:opacity-100"
                >
                  <X className="size-3.5" />
                </button>
              </div>
            ))}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                addAsset();
              }}
              className="flex h-8 items-center gap-2 rounded-lg px-2"
            >
              <Plus className="size-3.5 shrink-0 text-faint" />
              <input
                value={asset}
                onChange={(e) => setAsset(e.target.value)}
                onBlur={addAsset}
                placeholder="Paste a link to a Figma frame, video or Drive folder"
                className="min-w-0 flex-1 bg-transparent text-[13px] outline-none placeholder:text-faint"
              />
            </form>
          </div>
        </section>

        <section className="border-t border-line px-5 py-4">
          <h4 className="mb-2 text-[11.5px] font-semibold uppercase tracking-[0.06em] text-faint">Posted URL</h4>
          <div className="flex items-center gap-2">
            <Input
              value={postedUrl}
              onChange={(e) => setPostedUrl(e.target.value)}
              onBlur={() => postedUrl.trim() !== (post.postedUrl ?? "") && save({ postedUrl: postedUrl.trim() || null })}
              onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
              placeholder={post.status === "posted" ? "Add the live link so the team can find it" : "Added once it is live"}
            />
            {post.postedUrl ? (
              <Button size="icon" variant="ghost" onClick={() => window.open(post.postedUrl!, "_blank", "noopener")} aria-label="Open posted URL">
                <ExternalLink />
              </Button>
            ) : null}
          </div>
        </section>

        <section className="border-t border-line px-5 py-4">
          <h4 className="mb-2.5 text-[11.5px] font-semibold uppercase tracking-[0.06em] text-faint">History</h4>
          <History entityType="content_post" id={post.id} />
        </section>
      </div>
    </>
  );
}

/* ---------- Create ---------- */

export function NewPostDialog({
  open,
  onOpenChange,
  defaults,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  defaults?: { publishAt?: string | null; status?: ContentStatus };
  onCreated?: (p: ContentPost) => void;
}) {
  const { create } = useContentActions();
  const me = useMe().data?.member;
  const [title, setTitle] = useState("");
  const [platform, setPlatform] = useState<Platform>("LinkedIn");
  const [status, setStatus] = useState<ContentStatus>("idea");
  const [publishAt, setPublishAt] = useState<string | null>(null);
  const [ownerId, setOwnerId] = useState<string | null>(null);
  useEffect(() => {
    if (!open) return;
    setTitle("");
    setPlatform("LinkedIn");
    setStatus(defaults?.status ?? "idea");
    setPublishAt(defaults?.publishAt ?? null);
    setOwnerId(me?.id ?? null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || create.isPending) return;
    create.mutate(
      { title: title.trim(), platform, status, publishAt, ownerId },
      {
        onSuccess: (p) => {
          onOpenChange(false);
          toast.success(publishAt ? `Planned for ${dueLabel(publishAt.slice(0, 10))}` : "Idea saved");
          onCreated?.(p);
        },
      },
    );
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title="New post" description="Start with a working title. Copy, assets and the exact time can follow.">
        <form onSubmit={submit} className="flex flex-col gap-3 px-5 pb-5 pt-4">
          <Input autoFocus value={title} onChange={(e) => setTitle(e.target.value)} placeholder="For example Behind the build: milk lab level" />
          <div className="-mx-2 flex flex-wrap items-center gap-0.5">
            <PlatformPicker value={platform} onChange={setPlatform}>
              <FieldButton icon={<PlatformDot platform={platform} />}>{platform}</FieldButton>
            </PlatformPicker>
            <StatusPicker value={status} onChange={setStatus}>
              <FieldButton icon={<StatusIcon status={status} />}>{STATUS_LABEL[status]}</FieldButton>
            </StatusPicker>
            <PublishField value={publishAt} onChange={setPublishAt} />
            <MemberField value={ownerId} onChange={setOwnerId} compact />
          </div>
          <div className="flex items-center justify-end gap-2 pt-1">
            <DialogClose asChild>
              <Button size="sm" variant="ghost">
                Cancel
              </Button>
            </DialogClose>
            <Button size="sm" variant="primary" type="submit" disabled={!title.trim() || create.isPending}>
              Create post
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
