import { ProfilePhoto } from "@/components/ProfilePhoto";
import { Loading } from "@/components/Loading";
import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useMutation, useQuery } from "@tanstack/react-query";
import {
  ArrowLeft,
  ArrowUpRight,
  Building2,
  CalendarCheck2,
  MessageSquare,
  Search,
  Send,
} from "lucide-react";
import { toast } from "sonner";
import { apiGet, apiPost, errMsg } from "@/lib/api";
import { fmtDate, fmtTime } from "@/lib/format";
import type { ConversationView, Message } from "@/lib/types";
import { queryClient } from "@/lib/queryClient";
import { useMe } from "@/lib/useMe";
import { cn } from "@/lib/utils";
import { Empty, PageHeader } from "@/components/shell";

export function ContactOwner({ pid }: { pid: string }) {
  const navigate = useNavigate();
  const open = useMutation({
    mutationFn: () => apiPost<{ id: string }>("/student/properties/" + pid + "/conversation"),
    onSuccess: ({ id }) => {
      queryClient.invalidateQueries({ queryKey: ["convs"] });
      navigate("/messages?c=" + id);
    },
    onError: (e) => toast.error(errMsg(e, "Couldn’t reach the hostel owner")),
  });
  return (
    <button
      className="btn-outline !px-3 !py-2 text-sm"
      disabled={open.isPending}
      onClick={() => open.mutate()}
    >
      <MessageSquare size={16} />
      {open.isPending ? "Opening…" : "Message owner"}
    </button>
  );
}

function role(c: ConversationView) {
  return c.peer_role === "owner"
    ? "Hostel owner"
    : c.peer_role === "student"
      ? "Student"
      : c.peer_role || "Member";
}

function Avatar({ c }: { c: ConversationView }) {
  return <ProfilePhoto src={c.peer_avatar_url} />;
}

export function Messages() {
  const { data: me } = useMe();
  const uid = me?.profile.user_id;
  const [sp, setSp] = useSearchParams();
  const id = sp.get("c");
  const [search, setSearch] = useState("");
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const inbox = useQuery({
    queryKey: ["convs", uid],
    queryFn: () => apiGet<ConversationView[]>("/conversations"),
    enabled: !!uid,
    refetchInterval: 7000,
    retry: 1,
  });
  const rows = inbox.data ?? [];
  const cur = rows.find((c) => c.id === id);
  const first = rows[0]?.id;
  useEffect(() => {
    if (!id && first && window.matchMedia("(min-width: 768px)").matches)
      setSp({ c: first }, { replace: true });
  }, [id, first, setSp]);
  const list = rows.filter((c) =>
    [c.peer_name, c.property_name, c.city, role(c)]
      .join(" ")
      .toLowerCase()
      .includes(search.toLowerCase().trim()),
  );
  const timeline = useRef<HTMLDivElement>(null);
  const msgs = useQuery({
    queryKey: ["msgs", uid, id],
    queryFn: ({ signal }) => apiGet<Message[]>("/conversations/" + id + "/messages", signal),
    enabled: !!cur,
    refetchInterval: 4000,
    retry: 1,
  });
  const latest = msgs.data?.at(-1)?.id;
  useEffect(() => {
    const el = timeline.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [id, latest]);
  const { mutate: markRead } = useMutation({
    mutationFn: ({ thread, mid }: { thread: string; mid: string }) =>
      apiPost("/conversations/" + thread + "/read/" + mid),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["convs"] });
      queryClient.invalidateQueries({ queryKey: ["student-dash"] });
    },
  });
  useEffect(() => {
    if (!id || !latest || !cur?.unread || cur.last_id !== latest) return;
    const read = () => {
      if (!document.hidden) markRead({ thread: id, mid: latest });
    };
    read();
    document.addEventListener("visibilitychange", read);
    return () => document.removeEventListener("visibilitychange", read);
  }, [id, latest, cur?.unread, cur?.last_id, markRead]);
  const send = useMutation({
    mutationFn: ({ cid, text }: { cid: string; text: string }) =>
      apiPost<Message>("/conversations/" + cid + "/messages", { text: text.trim() }),
    onSuccess: async (message, { cid, text }) => {
      setDrafts((prev) => (prev[cid] === text ? { ...prev, [cid]: "" } : prev));
      // A poll started before the send must not overwrite the saved message.
      await queryClient.cancelQueries({ queryKey: ["msgs", uid, cid], exact: true });
      queryClient.setQueryData<Message[]>(["msgs", uid, cid], (old) =>
        old?.some((m) => m.id === message.id) ? old : [...(old ?? []), message],
      );
      // The POST already returned the saved message. Normal polling picks up replies.
      queryClient.invalidateQueries({ queryKey: ["convs"] });
    },
    onError: (e) => toast.error(errMsg(e, "Message wasn’t sent. Your draft is saved in this chat.")),
  });
  const draft = cur ? (drafts[cur.id] ?? "") : "";
  const sending = send.isPending && send.variables.cid === id;
  const owner = me?.profile.role === "owner";
  const unread = rows.filter((c) => c.unread).length;
  return (
    <div>
      <PageHeader title="Messages" />
      {inbox.isLoading ? (
        <Loading label="Loading conversations" layout={id ? "thread" : "inbox"} />
      ) : inbox.isError && !rows.length ? (
        <button className="btn-outline" onClick={() => inbox.refetch()}>
          Retry loading conversations
        </button>
      ) : !rows.length && !id ? (
        <Empty
          icon={<MessageSquare size={22} />}
          title="No conversations yet"
          hint={
            owner
              ? "Student enquiries and booking requests appear here."
              : "Send a message from a hostel listing or make a booking request to start a chat."
          }
          action={
            !owner ? (
              <Link to="/explore" className="btn-pill">
                Explore hostels
              </Link>
            ) : undefined
          }
        />
      ) : (
        <div className="card-soft grid h-[calc(100dvh-175px)] min-h-[400px] grid-rows-[minmax(0,1fr)] overflow-hidden rounded-lg md:grid-cols-[minmax(250px,32%)_minmax(0,1fr)]">
          <aside
            className={cn("min-h-0 min-w-0 flex-col border-line md:border-r", id ? "hidden md:flex" : "flex")}
          >
            <div className="border-b border-line p-4">
              <div className="mb-3 flex items-center justify-between text-sm font-semibold">
                Inbox{" "}
                <span className="rounded-lg bg-blue-50 px-2 py-1 text-xs font-medium text-blue-800">
                  {unread ? unread + " unread" : rows.length + " chats"}
                </span>
              </div>
              <label className="relative block">
                <Search className="absolute left-3 top-3 text-ink-2" size={16} />
                <input
                  aria-label="Search messages by contact or hostel"
                  data-testid="messages-search-input"
                  className="rn-field !bg-slate-50 !pl-9"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Name or hostel"
                />
              </label>
            </div>
            <div className="flex-1 divide-y divide-line overflow-y-auto">
              {!list.length && <p className="p-5 text-sm text-ink-2">No matching conversations</p>}
              {list.map((c) => (
                <button
                  type="button"
                  key={c.id}
                  aria-current={id === c.id ? "true" : undefined}
                  data-testid={"conversation-" + c.id}
                  onClick={() => setSp({ c: c.id })}
                  className={cn(
                    "flex w-full items-start gap-3 px-4 py-4 text-left transition-colors",
                    id === c.id ? "bg-blue-50 shadow-[inset_3px_0_#1765c0]" : "hover:bg-slate-50",
                  )}
                >
                  <Avatar c={c} />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1">
                      <span className="flex-1 truncate text-sm font-semibold">{c.peer_name}</span>
                      {c.unread && <span aria-label="Unread" className="size-2 rounded-full bg-blue-600" />}
                      <time className="text-[10px] text-ink-2">{fmtTime(c.last_at)}</time>
                    </span>
                    <span className="block truncate text-xs capitalize text-blue-800">{role(c)}</span>
                    {c.property_name && (
                      <span className="mt-1 flex items-center gap-1 text-xs font-medium">
                        <Building2 size={13} className="shrink-0" />
                        <span className="truncate">{c.property_name}</span>
                      </span>
                    )}
                    <span className="mt-1 block truncate text-xs text-ink-2">
                      {drafts[c.id]
                        ? "Draft · " + drafts[c.id]
                        : (c.sent_by_me ? "You · " : "") + (c.last_message || "Start a conversation")}
                    </span>
                  </span>
                </button>
              ))}
            </div>
          </aside>
          {!cur ? (
            <div
              className={cn(
                "place-content-center gap-3 p-5 text-center text-sm",
                id ? "grid" : "hidden md:grid",
              )}
            >
              {id
                ? inbox.isFetching
                  ? "Opening conversation…"
                  : "This conversation is unavailable."
                : "Select a conversation"}
              {id && (
                <button className="btn-outline" onClick={() => setSp({})}>
                  Back to inbox
                </button>
              )}
            </div>
          ) : (
            <section className="flex min-h-0 min-w-0 flex-col">
              <header className="flex items-center gap-3 border-b border-line p-4">
                <button
                  className="md:hidden"
                  aria-label="Back to inbox"
                  data-testid="messages-back-button"
                  onClick={() => setSp({})}
                >
                  <ArrowLeft size={18} />
                </button>
                <Avatar c={cur} />
                <div className="min-w-0">
                  <h2 data-testid="chat-peer-name" className="break-words text-base font-semibold">
                    {cur.peer_name}
                  </h2>
                  <p className="text-xs capitalize text-ink-2">{role(cur)}</p>
                </div>
              </header>
              {cur.property_id && (
                <Link
                  to={
                    owner
                      ? "/owner/properties/" + cur.property_id + "?tab=requests"
                      : "/property/" + cur.property_id
                  }
                  className="flex items-center gap-2 border-b border-line bg-blue-50/60 px-4 py-2 text-xs font-medium text-blue-900"
                >
                  {cur.thumbnail ? (
                    <img className="h-8 w-10 rounded-lg object-cover" alt="" src={cur.thumbnail} />
                  ) : (
                    <Building2 size={16} />
                  )}
                  <span className="min-w-0 flex-1 break-words">
                    {[cur.property_name, cur.city].filter(Boolean).join(" · ")}
                  </span>
                  <span className="hidden md:inline">{owner ? "Requests" : "View hostel"}</span>
                  <ArrowUpRight size={15} />
                </Link>
              )}
              <div
                key={cur.id}
                ref={timeline}
                role="log"
                aria-label={"Chat with " + cur.peer_name}
                data-testid="chat-messages"
                className="min-h-0 flex-1 space-y-3 overflow-y-auto bg-[#f6f8fc] px-4 py-5 sm:px-6"
              >
                {msgs.isLoading && <Loading label="Loading messages" layout="messages" className="py-3" />}
                {msgs.data?.length === 0 && (
                  <p className="mx-auto max-w-xs rounded-lg bg-white p-4 text-center text-sm text-ink-2">
                    Say hello to {cur.peer_name} and ask about the hostel.
                  </p>
                )}
                {msgs.data?.map((m, i, all) => {
                  const mine = m.sender_id === uid;
                  const who = mine ? "You" : cur.peer_name;
                  return (
                    <div key={m.id}>
                      {(!i || fmtDate(all[i - 1].created_at) !== fmtDate(m.created_at)) && (
                        <p className="mb-4 text-center text-xs text-ink-2">{fmtDate(m.created_at)}</p>
                      )}
                      {m.event ? (
                        <div className="mx-auto max-w-md rounded-lg border border-line bg-white px-4 py-3 text-sm">
                          <p className="mb-1 flex items-center gap-2 text-xs font-medium text-blue-800">
                            <CalendarCheck2 className="shrink-0" size={15} />
                            Booking · {who}
                            <time className="ml-auto shrink-0 text-ink-2">{fmtTime(m.created_at)}</time>
                          </p>
                          <div className="whitespace-pre-wrap [overflow-wrap:anywhere]">{m.text}</div>
                        </div>
                      ) : (
                        <div className={cn("flex", mine ? "justify-end" : "justify-start")}>
                          <div
                            className={cn(
                              "max-w-[84%] whitespace-pre-wrap rounded-lg px-4 py-2.5 text-sm shadow-sm [overflow-wrap:anywhere]",
                              mine ? "bg-[#1865bc] text-white" : "border border-line bg-white",
                            )}
                          >
                            <p
                              className={cn(
                                "mb-1 text-xs font-medium",
                                mine ? "text-blue-100" : "text-blue-800",
                              )}
                            >
                              {who}
                            </p>
                            {m.text}
                            <p
                              className={cn(
                                "mt-1 text-right text-[10px]",
                                mine ? "text-blue-100" : "text-ink-2",
                              )}
                            >
                              {fmtTime(m.created_at)}
                            </p>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
              {msgs.isError || inbox.isError ? (
                <button
                  className="btn-outline m-3"
                  onClick={() => {
                    msgs.refetch();
                    inbox.refetch();
                  }}
                >
                  Retry loading messages
                </button>
              ) : cur.available === false ? (
                <p className="p-4 text-sm text-ink-2">
                  This contact is unavailable. You can still read this conversation.
                </p>
              ) : (
                <form
                  className="flex items-center gap-2 border-t border-line p-3"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!sending && draft.trim()) send.mutate({ cid: cur.id, text: draft });
                  }}
                >
                  <input
                    className="rn-field min-w-0 flex-1 !py-3"
                    data-testid="chat-message-input"
                    aria-label={"Message " + cur.peer_name}
                    placeholder={"Message " + cur.peer_name + "…"}
                    maxLength={2000}
                    value={draft}
                    disabled={sending}
                    onChange={(e) => setDrafts({ ...drafts, [cur.id]: e.target.value })}
                  />
                  <button
                    aria-label="Send"
                    data-testid="chat-send-button"
                    disabled={sending || !draft.trim()}
                    className="grid size-11 shrink-0 place-items-center rounded-lg bg-[#1665bd] text-white disabled:opacity-50"
                  >
                    <Send size={18} />
                  </button>
                </form>
              )}
            </section>
          )}
        </div>
      )}
    </div>
  );
}
