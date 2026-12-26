import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useMutation, useQuery } from "@tanstack/react-query";
import {
  ArrowRight,
  BadgeCheck,
  CheckCircle2,
  Circle,
  FileCheck2,
  FileText,
  GraduationCap,
  House,
  IdCard,
  Image,
  LockKeyhole,
  MapPin,
  PenLine,
  ShieldCheck,
  Upload,
  UserRound,
  UsersRound,
} from "lucide-react";
import { toast } from "sonner";
import type { Profile } from "@/lib/types";
import { apiGet, apiPatch, apiUpload, errMsg } from "@/lib/api";
import { initials } from "@/lib/format";
import { queryClient } from "@/lib/queryClient";

export const docs = [
  ["photo", "Photograph", Image],
  ["government", "Government ID", IdCard],
  ["institute", "College or institute ID", GraduationCap],
  ["signature", "Signature", PenLine],
  ["guardian", "Guardian ID", ShieldCheck],
] as const;
type Info = { missing: string[]; documents: string[]; ready: boolean };
type Field = [keyof Profile, string, string?];
const sections: { name: string; icon: typeof UserRound; fields: Field[] }[] = [
  {
    name: "Personal",
    icon: UserRound,
    fields: [
      ["full_name", "Full name"],
      ["phone", "Mobile number", "tel"],
      ["dob", "Date of birth", "date"],
      ["gender", "Gender"],
    ],
  },
  {
    name: "Education",
    icon: GraduationCap,
    fields: [
      ["college", "College or institute"],
      ["course", "Course and year"],
    ],
  },
  {
    name: "Address",
    icon: MapPin,
    fields: [
      ["address", "Permanent address"],
      ["city", "City or town"],
    ],
  },
  {
    name: "Guardian",
    icon: UsersRound,
    fields: [
      ["guardian_name", "Guardian’s full name"],
      ["guardian_phone", "Contact number", "tel"],
    ],
  },
  { name: "Documents", icon: FileCheck2, fields: [] },
];
export function useAdmission(enabled = true) {
  return useQuery({
    queryKey: ["admission"],
    queryFn: () => apiGet<Info>("/student/admission"),
    enabled,
    retry: false,
  });
}
export function ProfileGate({ ready, to = "/student/stay" }: { ready?: boolean; to?: string }) {
  return ready ? (
    <p className="my-2 text-xs leading-5 text-ink-2">
      Continuing shares this profile and your five documents with the hostel owner for admission. Only submit
      a guardian ID with their permission.
    </p>
  ) : (
    <Link
      to={"/profile?return=" + encodeURIComponent(to)}
      className="my-3 flex items-center gap-3 rounded-lg bg-amber-50 p-3 text-sm font-medium text-amber-900"
    >
      <IdCard className="shrink-0" size={18} />
      Complete your profile and documents before paying the deposit <ArrowRight size={16} />
    </Link>
  );
}

export function StudentProfile({ profile: p }: { profile: Profile }) {
  const info = useAdmission();
  const [sp] = useSearchParams();
  const back = sp.get("return") ?? "";
  const dest = /^\/(property\/[a-zA-Z0-9_-]+|student\/stay)$/.test(back) ? back : "/student/stay";
  const [draft, setDraft] = useState<Partial<Profile>>({});
  const [step, setStep] = useState(0);
  const [rev, setRev] = useState(0);
  const section = sections[step];
  const complete = sections.map(
    ({ fields }) =>
      !!info.data &&
      (fields.length
        ? fields.every(([key]) => !info.data.missing.includes(key))
        : docs.every(([key]) => info.data.documents.includes(key))),
  );
  const total = complete.filter(Boolean).length;
  const save = useMutation({
    mutationFn: () => apiPatch<Profile>("/me", draft),
    onSuccess: async (profile) => {
      queryClient.setQueryData(["me"], (old: object | undefined) => ({ ...old, profile }));
      setDraft({});
      const status = await info.refetch();
      if (status.data?.missing.some((k) => section.fields.some(([name]) => k === name))) {
        toast.info("Progress saved. Check the remaining fields in this section.");
      } else {
        toast.success("Profile saved");
        if (section.fields.length) setStep(step + 1);
      }
    },
    onError: (e) => toast.error(errMsg(e)),
  });
  const upload = useMutation({
    mutationFn: ({ key, file }: { key: string; file: File }) => apiUpload("/student/admission/" + key, file),
    onSuccess: async (_, input) => {
      if (input.key === "photo") queryClient.invalidateQueries({ queryKey: ["me"] });
      await info.refetch();
      setRev((n) => n + 1);
      toast.success("Document saved", { id: "student-file" });
    },
    onError: (e) => toast.error(errMsg(e)),
  });
  const dirty = Object.keys(draft).length > 0;
  const ready = info.data?.ready && !dirty;
  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">My profile</h1>
          <p className="mt-1 text-sm text-ink-2">Keep your details ready for hostel admission.</p>
        </div>
        <Link className="btn-outline text-sm" to="/student/roommates">
          <UsersRound size={16} /> Roommate quiz
        </Link>
      </header>
      <div className="grid items-start gap-5 lg:grid-cols-[286px_minmax(0,1fr)]">
        <aside className="card-soft overflow-hidden" data-testid="profile-banner">
          <div className="relative h-20 overflow-hidden bg-gradient-to-r from-[#132e50] to-[#2366ad]">
            <House
              size={112}
              strokeWidth={1}
              className="absolute -bottom-6 right-4 -rotate-6 text-white/15"
            />
          </div>
          <div className="relative px-5 pb-5">
            <div className="-mt-10 grid size-20 place-items-center overflow-hidden rounded-full border-4 border-white bg-blue-100 text-xl font-semibold text-blue-800">
              {info.data?.documents.includes("photo") ? (
                <img
                  src={"/api/student/admission/photo?v=" + rev}
                  className="size-full object-cover"
                  alt="Profile"
                />
              ) : p.avatar_url ? (
                <img src={p.avatar_url} className="size-full object-cover" alt="" />
              ) : (
                initials(p.full_name)
              )}
            </div>
            <h2 className="mt-3 break-words text-lg font-semibold" data-testid="profile-name">
              {p.full_name}
            </h2>
            <p className="break-all text-xs text-ink-2">{p.email}</p>
            <div className="my-5">
              <div className="mb-2 flex justify-between text-xs font-medium">
                <span>{ready ? "Ready for admission" : "Profile progress"}</span>
                <span>{total} of 5</span>
              </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-slate-100">
                <div
                  className={
                    "h-full rounded-full transition-all " + (ready ? "bg-emerald-600" : "bg-[#1765c0]")
                  }
                  style={{ width: total * 20 + "%" }}
                />
              </div>
            </div>
            <nav
              className="grid grid-cols-2 gap-1 sm:grid-cols-3 lg:grid-cols-1"
              aria-label="Profile sections"
            >
              {sections.map(({ icon: Icon, name }, i) => (
                <button
                  key={name}
                  type="button"
                  data-testid={"profile-tab-" + name.toLowerCase()}
                  aria-current={step === i ? "step" : undefined}
                  disabled={save.isPending}
                  className={
                    "flex items-center gap-2 rounded-lg px-2 py-3 text-left text-xs font-medium sm:text-sm " +
                    (step === i ? "bg-blue-50 text-blue-800" : "text-ink-2 hover:bg-lav-3")
                  }
                  onClick={() => setStep(i)}
                >
                  <Icon size={16} />
                  {name}
                  {complete[i] ? (
                    <CheckCircle2 size={15} aria-label="Complete" className="ml-auto text-emerald-600" />
                  ) : (
                    <Circle size={14} aria-label="Incomplete" className="ml-auto text-slate-300" />
                  )}
                </button>
              ))}
            </nav>
          </div>
        </aside>
        <main className="min-w-0 space-y-4">
          {info.isError && (
            <button className="btn-outline" onClick={() => info.refetch()}>
              Retry profile check
            </button>
          )}
          {ready && (
            <div className="flex flex-wrap items-center gap-3 rounded-lg bg-emerald-50 p-4 text-sm text-emerald-900">
              <BadgeCheck size={20} />
              All required details and files are saved.
              <Link className="ml-auto font-semibold" to={dest}>
                {back ? "Return to booking" : "My Stay"} →
              </Link>
            </div>
          )}
          <section className="card-soft p-5 sm:p-7">
            <div className="mb-5 flex items-center gap-3 border-b border-line pb-5">
              <span className="grid size-11 shrink-0 place-items-center rounded-lg bg-blue-50 text-blue-700">
                <section.icon size={22} />
              </span>
              <div>
                <h2 className="text-lg font-semibold">
                  {section.name}
                  {step === 0 ? " details" : ""}
                </h2>
                <p className="text-xs text-ink-2">
                  {step === 4
                    ? "Up to 5 MB each. Upload JPG, PNG, WebP or PDF. Use images for your photo and signature."
                    : "Complete this section before making a security deposit."}
                </p>
              </div>
            </div>
            {section.fields.length > 0 ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (dirty) save.mutate();
                  else if (complete[step]) setStep(step + 1);
                }}
              >
                <div className="grid gap-5 sm:grid-cols-2">
                  {section.fields.map(([key, label, type]) => (
                    <label
                      className={"text-sm font-medium " + (key === "address" ? "sm:col-span-2" : "")}
                      key={key}
                    >
                      {label}
                      <input
                        type={type ?? "text"}
                        data-testid={"profile-" + key + "-input"}
                        value={String(draft[key] ?? p[key] ?? "")}
                        disabled={save.isPending}
                        onChange={(e) => setDraft({ ...draft, [key]: e.target.value })}
                        className="rn-field mt-2 !py-3 font-normal"
                        maxLength={key === "address" ? 350 : 120}
                      />
                      {info.data?.missing.includes(key) && p[key] && draft[key] === undefined ? (
                        <small className="text-amber-800">
                          {type === "tel" ? "Enter 7 to 15 digits" : "Check this value"}
                        </small>
                      ) : null}
                    </label>
                  ))}
                  {step === 0 && (
                    <>
                      <label className="text-sm font-medium sm:col-span-2">
                        Medical notes or allergies <span className="font-normal text-ink-2">(optional)</span>
                        <textarea
                          className="rn-field mt-2 font-normal"
                          value={draft.medical_notes ?? p.medical_notes}
                          onChange={(e) => setDraft({ ...draft, medical_notes: e.target.value })}
                        />
                      </label>
                      <p className="sm:col-span-2 text-xs text-ink-2">
                        Use the name on your government ID. You can save your progress and return later.
                      </p>
                    </>
                  )}
                </div>
                <footer className="mt-6 flex items-center justify-between border-t border-line pt-5">
                  <span className="text-xs text-ink-2">
                    {dirty ? "Unsaved changes" : "Step " + (step + 1) + " of 5"}
                  </span>
                  <button
                    disabled={save.isPending || (!dirty && !complete[step])}
                    data-testid="profile-save-button"
                    className="btn-pill"
                  >
                    {save.isPending ? "Saving…" : dirty ? "Save & continue" : "Continue"}
                    <ArrowRight size={16} />
                  </button>
                </footer>
              </form>
            ) : (
              <div className="divide-y divide-line">
                {docs.map(([key, label, Icon]) => {
                  const exists = info.data?.documents.includes(key);
                  const allowed =
                    "image/jpeg,image/png,image/webp" +
                    (["photo", "signature"].includes(key) ? "" : ",application/pdf");
                  return (
                    <div key={key} className="flex flex-wrap items-center gap-3 py-4">
                      <Icon size={19} className="text-ink-2" />
                      <div className="min-w-32 flex-1">
                        <p className="text-sm font-medium">{label}</p>
                        <p className={"text-xs " + (exists ? "text-emerald-700" : "text-ink-2")}>
                          {exists ? "Uploaded" : "Required"}
                        </p>
                      </div>
                      {exists && (
                        <a
                          href={"/api/student/admission/" + key}
                          className="text-sm font-medium text-violet-brand"
                          target="_blank"
                          rel="noreferrer"
                        >
                          View
                        </a>
                      )}
                      <label className="btn-outline cursor-pointer !px-3 !py-2 text-xs focus-within:ring-2">
                        <Upload size={15} />
                        {upload.isPending && upload.variables.key === key
                          ? "Saving…"
                          : exists
                            ? "Replace"
                            : "Upload"}
                        <input
                          type="file"
                          aria-label={label}
                          className="sr-only"
                          disabled={upload.isPending}
                          accept={allowed}
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            e.target.value = "";
                            if (!file) return;
                            if (file.size > 5242880 || !allowed.split(",").includes(file.type))
                              return toast.error("Check the document type and 5 MB limit");
                            upload.mutate({ key, file });
                          }}
                        />
                      </label>
                    </div>
                  );
                })}
                {dirty && (
                  <button className="btn-pill mt-4" disabled={save.isPending} onClick={() => save.mutate()}>
                    Save profile changes
                  </button>
                )}
              </div>
            )}
          </section>
          <div className="flex gap-3 rounded-lg border border-line bg-lav-3 p-4 text-xs leading-5 text-ink-2">
            <LockKeyhole size={17} className="mt-0.5 shrink-0" />
            <div>
              <strong className="block text-sm text-ink">Who can see my documents?</strong>Only you and the
              owner of a hostel you submit them to for admission. Your roommates cannot see IDs or guardian
              details. Upload your guardian’s document with permission. Replacements apply to future
              submissions.
            </div>
          </div>
          {step !== 4 && (
            <button
              onClick={() => setStep(4)}
              className="flex items-center gap-2 text-sm font-medium text-violet-brand"
            >
              <FileText size={16} />
              {info.data?.documents.length ?? 0} of 5 documents uploaded <ArrowRight size={15} />
            </button>
          )}
        </main>
      </div>
    </div>
  );
}
