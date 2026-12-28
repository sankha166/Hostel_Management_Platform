import { Loading } from "@/components/Loading";
import { useEffect, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { BedDouble, Users } from "lucide-react";
import { ApiError, apiGet, apiPut, errMsg } from "@/lib/api";
import type { RoommateMatch, RoommateProfile, RoommateProfileIn } from "@/lib/types";
import { Empty, PageHeader, Pill } from "@/components/shell";
import { queryClient } from "@/lib/queryClient";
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
  const [ans, setAns] = useState<Partial<RoommateProfileIn>>({});
  useEffect(() => { if (prof.data) setAns(prof.data); }, [prof.data]);
  const matches = useQuery({
    queryKey: ["roommates"], enabled: !!prof.data, retry: false,
    queryFn: () => apiGet<RoommateMatch[]>("/student/roommates"),
  });
  const save = useMutation({
    mutationFn: () => apiPut<RoommateProfile>("/student/roommate-profile", ans),
    onSuccess: () => { toast.success("Habits saved — compatibility updated"); queryClient.invalidateQueries({ queryKey: ["roommate-profile"] }); queryClient.invalidateQueries({ queryKey: ["roommates"] }); },
    onError: (e) => toast.error(errMsg(e)),
  });
  if (prof.isLoading) return <Loading label="Loading roommate preferences" layout="quiz" />;
  const complete = QUESTIONS.every((q) => ans[q.key]);

  return (
    <div>
      <PageHeader title="Roommate Compatibility" subtitle="Answer 5 quick questions to see how well you match others in your hostel. Your answers stay private." />
      <div className="grid gap-5 lg:grid-cols-[1.1fr_1fr]">
        <form className="card-soft space-y-5 p-5" data-testid="roommate-quiz-form" onSubmit={(e) => { e.preventDefault(); if (!complete) { toast.error("Answer all 5 questions"); return; } save.mutate(); }}>
          {QUESTIONS.map((q) => (
            <div key={q.key}>
              <p className="mb-2 text-sm font-bold text-ink">{q.q}</p>
              <div className="flex flex-wrap gap-2">{q.opts.map(([v, l]) => (
                <button type="button" key={v} onClick={() => setAns({ ...ans, [q.key]: v })}
                  className={cn("rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors", ans[q.key] === v ? "border-violet-brand bg-violet-brand text-white" : "border-line bg-white text-ink-2 hover:border-violet-brand")}
                  data-testid={`quiz-${q.key}-${v}`}>{l}</button>))}</div>
            </div>
          ))}
          <button disabled={save.isPending} className="btn-pill w-full" data-testid="roommate-quiz-save-button">{save.isPending ? "Saving…" : prof.data ? "Update my habits" : "Save & see matches"}</button>
        </form>
        <div className="space-y-3" data-testid="roommate-matches-list">
          <p className="flex items-center gap-2 font-bold text-ink"><Users className="h-4 w-4 text-violet-brand" /> Your matches</p>
          {!prof.data && <Empty title="Take the quiz first" hint="Your matches with people in your hostel will appear here." />}
          {matches.isLoading && <Loading label="Loading roommate matches" layout="rows" className="card-soft px-4" />}
          {prof.data && matches.error instanceof ApiError && <Empty title="Couldn't load matches" hint={errMsg(matches.error)} />}
          {prof.data && matches.data?.length === 0 && <Empty title="No matches yet" hint="No one else in your hostel has taken the quiz yet — check back soon." />}
          {matches.data?.map((m, i) => (
            <div key={i} className="card-soft flex items-center gap-4 p-4" data-testid={`roommate-match-${i}`}>
              <span className="flex h-11 w-11 items-center justify-center rounded-full bg-lav-3 font-bold text-violet-brand">{m.first_name[0]}</span>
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
