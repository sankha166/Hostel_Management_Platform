import { Link, useSearchParams } from "react-router-dom";
import { ProfilePhoto } from "@/components/ProfilePhoto";
import { Loading } from "@/components/Loading";
import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { BedDouble, Users } from "lucide-react";
import { ApiError, apiGet, apiPut, errMsg } from "@/lib/api";
import type { Booking, RoommateMatch, RoommateProfile, RoommateProfileIn } from "@/lib/types";
import { Empty, PageHeader, Pill } from "@/components/shell";
import { queryClient, refreshRecords } from "@/lib/queryClient";
import { cn } from "@/lib/utils";

const QUESTIONS: { key: keyof RoommateProfileIn; q: string; opts: [string, string][] }[] = [
  { key: "sleep", q: "When do you usually sleep?", opts: [["early_bird", "Early bird (before 11pm)"], ["flexible", "Flexible"], ["night_owl", "Night owl (after 1am)"]] },
  { key: "study", q: "How do you like to study?", opts: [["silent", "In silence"], ["music", "With music"], ["group", "In groups"]] },
  { key: "food", q: "Your food preference?", opts: [["veg", "Vegetarian"], ["eggetarian", "Eggetarian"], ["non_veg", "Non-veg"], ["any", "Anything"]] },
  { key: "cleanliness", q: "How tidy are you?", opts: [["very_tidy", "Very tidy"], ["tidy", "Reasonably tidy"], ["relaxed", "Relaxed"]] },
  { key: "noise", q: "Room atmosphere you prefer?", opts: [["quiet", "Quiet"], ["moderate", "Moderate"], ["lively", "Lively"]] },
];

const tone = (m: number) => (m >= 75 ? "green" : m >= 50 ? "amber" : "red") as "green" | "amber" | "red";

export function RoommatesPage() {
  const prof = useQuery({ queryKey: ["roommate-profile"], queryFn: () => apiGet<RoommateProfile | null>("/student/roommate-profile") });
  const [draft, setAns] = useState<Partial<RoommateProfileIn> | null>(null);
  const ans = draft ?? prof.data ?? {};
  const bookings = useQuery({
    queryKey: ["my-bookings"], queryFn: () => apiGet<Booking[]>("/student/bookings"), refetchInterval: 15000,
  });
  const [params] = useSearchParams();
  const id = params.get("invitation");
  const offers = bookings.data?.filter(b => b.source === "owner" && ["invited", "accepted", "holding"].includes(b.status));
  const offer = id ? offers?.find(b => b.id === id) : offers?.find(b => b.status !== "invited") ?? offers?.[0];
  const matches = useQuery({
    queryKey: ["roommates"], enabled: !!prof.data, retry: false,
    queryFn: () => apiGet<RoommateMatch[]>("/student/roommates"),
  });
  const save = useMutation({
    mutationFn: () => apiPut<RoommateProfile>("/student/roommate-profile", ans),
    onSuccess: (data) => {
      queryClient.setQueryData(["roommate-profile"], data);
      setAns(null);
      toast.success("Compatibility survey saved");
      refreshRecords("roommates", "my-bookings", "notifications", "dashboard-activity", "convs", "msgs");
    },
    onError: (e) => toast.error(errMsg(e)),
  });
  if (prof.isLoading) return <Loading label="Loading roommate preferences" layout="quiz" />;
  if (prof.isError) return <button className="btn-outline" onClick={() => prof.refetch()}>Retry loading survey</button>;
  const answered = QUESTIONS.filter(q => ans[q.key]).length;
  const complete = answered === QUESTIONS.length;

  return (
    <div>
      <PageHeader title="Compatibility Survey" subtitle="Answer five questions about daily life. Only match scores are shared with the owner and other residents." />
      {offer && (
        <section className="card-soft mb-4 flex flex-wrap items-center justify-between gap-3 p-4 text-sm">
          <div>
            <p className="font-semibold">{offer.property_name} · {prof.data ? "Survey complete" : offer.survey_required ? offer.status === "invited" ? "Required before acceptance" : "Required before allocation" : "Optional survey"}</p>
            <p className="mt-1 text-xs text-ink-2">
              {prof.data ? offer.status === "invited" ? "Return to My Stay to accept the invitation." : "Your scores are available for room allocation." : "Help your owner compare available rooms and find compatible roommates."}
            </p>
          </div>
          <Link className="fin-link" to="/student/stay">Back to My Stay →</Link>
        </section>
      )}
      <div className="grid gap-5 lg:grid-cols-[1.1fr_1fr]">
        <form className="card-soft space-y-5 p-5" data-testid="roommate-quiz-form" onSubmit={(e) => { e.preventDefault(); if (!complete) { toast.error("Answer all 5 questions"); return; } save.mutate(); }}>
          <div className="flex items-center justify-between gap-4 text-sm font-medium">
            <span>{prof.data && !draft ? "Survey saved" : answered + " of 5 answered"}</span>
            <progress className="h-2 w-1/2 accent-blue-600" aria-label="Questions answered" value={answered} max={5} />
          </div>
          {QUESTIONS.map((q) => (
            <div key={q.key}>
              <p className="mb-2 text-sm font-bold text-ink">{q.q}</p>
              <div className="flex flex-wrap gap-2">{q.opts.map(([v, l]) => (
                <button type="button" disabled={save.isPending} aria-pressed={ans[q.key] === v} key={v} onClick={() => setAns({ ...ans, [q.key]: v })}
                  className={cn("rounded-lg border px-3.5 py-1.5 text-xs font-semibold transition-colors", ans[q.key] === v ? "border-violet-brand bg-violet-brand text-white" : "border-line bg-card text-ink-2 hover:border-violet-brand")}
                  data-testid={`quiz-${q.key}-${v}`}>{l}</button>))}</div>
            </div>
          ))}
          <button disabled={save.isPending || !complete || !draft} className="btn-pill w-full" data-testid="roommate-quiz-save-button">{save.isPending ? "Saving…" : prof.data ? "Update survey" : "Submit survey"}</button>
        </form>
        <div className="space-y-3" data-testid="roommate-matches-list">
          <p className="flex items-center gap-2 font-bold text-ink"><Users className="h-4 w-4 text-violet-brand" /> Your matches</p>
          {!prof.data && <Empty title="Complete your survey" hint="Your matches with people in your hostel will appear here." />}
          {matches.isLoading && <Loading label="Loading roommate matches" layout="rows" className="card-soft px-4" />}
          {prof.data && matches.error instanceof ApiError && <Empty title="Couldn't load matches" hint={errMsg(matches.error)} />}
          {prof.data && matches.data?.length === 0 && <Empty title="No matches yet" hint="Matches appear after allocation when other residents have completed their surveys." />}
          {matches.data?.map((m, i) => (
            <div key={i} className="card-soft flex items-center gap-4 p-4" data-testid={`roommate-match-${i}`}>
              <ProfilePhoto src={m.avatar_url} className="size-11" />
              <div className="min-w-0 flex-1">
                <p className="font-bold text-ink" data-testid={`roommate-match-name-${i}`}>{m.first_name}</p>
                <p className="flex items-center gap-1 text-xs text-ink-2"><BedDouble className="h-3.5 w-3.5" /> Room {m.room_number}{m.same_room && <span className="ml-1"><Pill tone="violet">Your room</Pill></span>}</p>
              </div>
              <div className="w-28 text-right">
                <Pill tone={tone(m.match)}><span data-testid={`roommate-match-score-${i}`}>{m.match}% match</span></Pill>
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-lav-3"><div className="h-full rounded-full bg-violet-brand transition-[width] duration-700" style={{ width: `${m.match}%` }} /></div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
