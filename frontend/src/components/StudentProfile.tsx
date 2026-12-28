import { Loading } from "@/components/Loading";
import { useRef, useState } from "react";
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
import { STATES, districtOptions, cityFromDistrict, PIN_RE } from "@/lib/india";
import { ApiError, apiGet, apiPatch, apiUpload, errMsg } from "@/lib/api";
import { initials } from "@/lib/format";
import { queryClient } from "@/lib/queryClient";

export const docs = [
  ["photo", "Photograph", Image],
  ["government", "Government ID", IdCard],
  ["institute", "College or institute ID", GraduationCap],
  ["signature", "Signature", PenLine],
  ["guardian", "Guardian ID", ShieldCheck],
  ["address", "Proof of address", House],
] as const;
type Info = {
  missing: string[];
  documents: string[];
  ready: boolean;
  completed: number;
  total: number;
  types: Record<string, string>;
  options: Record<string, string[]>;
  choices: Record<string, string[]>;
  required: string[];
};
type Field = [keyof Profile, string, string?];
const sections: { name: string; hint: string; icon: typeof UserRound; fields: Field[]; files: string[] }[] = [
  {
    name: "Personal",
    icon: UserRound,
    hint: "Enter your name as it appears on your ID. Choose Unknown if you’re unsure of your blood group.",
    fields: [
      ["full_name", "Full name"],
      ["phone", "Mobile number", "tel"],
      ["dob", "Date of birth", "date"],
      ["gender", "Gender"],
      ["blood_group", "Blood group"],
    ],
    files: ["photo", "government", "signature"],
  },
  {
    name: "Education",
    icon: GraduationCap,
    hint: "Enter the address of the campus you attend to find hostels in the same area.",
    fields: [
      ["institute_type", "Institution type"],
      ["college", "College or institute name"],
      ["course", "Degree and specialisation"],
      ["study_year", "Year of study"],
      ["college_address", "Campus, street and locality"],
      ["college_state", "State or union territory"],
      ["college_district", "District"],
      ["college_city", "City or town"],
      ["college_pincode", "PIN code"],
    ],
    files: ["institute"],
  },
  {
    name: "Address",
    icon: MapPin,
    hint: "Use your permanent home address, even if you currently live in a hostel.",
    fields: [
      ["address", "House, street and locality"],
      ["state", "State or union territory"],
      ["district", "District"],
      ["city", "City or town"],
      ["pincode", "PIN code"],
    ],
    files: ["address"],
  },
  {
    name: "Guardian",
    icon: UsersRound,
    hint: "Add at least one parent or guardian we can contact in an emergency. Get permission before uploading their ID.",
    fields: [
      ["guardian_name", "Guardian’s full name"],
      ["guardian_relation", "Relationship to you"],
      ["guardian_phone", "Mobile number", "tel"],
      ["alternate_name", "Second guardian’s name"],
      ["alternate_relation", "Relationship to you"],
      ["alternate_phone", "Second mobile number", "tel"],
    ],
    files: ["guardian"],
  },
  {
    name: "Documents",
    icon: FileCheck2,
    hint: "Review your files before you share them with a hostel. Address proof is optional.",
    fields: [],
    files: docs.map(([key]) => key),
  },
];
const incompatible =
  "Student document service unavailable. Check that the frontend and backend are on the same release and /api reaches the updated backend.";
const uploadError = (error: unknown) =>
  error instanceof ApiError && error.status === 404
    ? incompatible
    : errMsg(error, "Couldn’t save the document. Check your connection and retry.");
export function useAdmission(enabled = true) {
  return useQuery({
    queryKey: ["admission"],
    queryFn: async () => {
      const data = await apiGet<Info>("/student/admission");
      if (!data.options || !data.choices) throw new ApiError(404, null);
      return data;
    },
    enabled,
    retry: false,
  });
}
export function ProfileGate({ ready, to = "/student/stay" }: { ready?: boolean; to?: string }) {
  return ready ? (
    <p className="my-2 text-xs leading-5 text-ink-2">
      Continuing shares your admission details, including blood group, guardian contacts and uploaded
      documents, with the hostel owner. Only submit a guardian ID with their permission.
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
  const [step, changeStep] = useState(0);
  const panel = useRef<HTMLElement>(null);
  function setStep(next: number) {
    changeStep(next);
    requestAnimationFrame(() => {
      if (panel.current && (window.innerWidth < 1024 || panel.current.getBoundingClientRect().top < 64)) {
        panel.current.focus({ preventScroll: true });
        panel.current.scrollIntoView({ block: "start" });
      }
    });
  }
  const [rev, setRev] = useState(0);
  const [checked, markChecked] = useState<number[]>([]);
  const section = sections[step];
  const saved = info.data;
  const [selected, selectType] = useState<Record<string, string>>({});
  const value = (key: keyof Profile) => String(draft[key] ?? p[key] ?? "");
  const [backup, showBackup] = useState(!!(p.alternate_name || p.alternate_phone || p.alternate_relation));
  const [custom, customDistrict] = useState<Record<string, boolean>>({});
  const complete = sections.map(
    ({ fields, files }) =>
      !!saved &&
      fields.every(([k]) => !saved.missing.includes(k)) &&
      files.every((k) => !saved.required.includes(k) || saved.documents.includes(k)),
  );
  const requiredCount = saved?.required.filter((k) => saved.documents.includes(k)).length ?? 0;
  const percent = saved ? Math.floor((100 * saved.completed) / saved.total) : 0;
  function field([key, label, type]: Field) {
    const campus = key.startsWith("college_");
    const state = campus ? "college_state" : "state",
      district = campus ? "college_district" : "district",
      city = campus ? "college_city" : "city";
    const pin = key.endsWith("pincode");
    const postal = campus ? "college_pincode" : "pincode";
    const options =
      key === state
        ? STATES
        : key === district
          ? districtOptions(value(state), value(district))
          : saved?.choices[key];
    const val = value(key);
    const change = (v: string) => {
      if (key === state) {
        customDistrict({ ...custom, [district]: false });
        setDraft({ ...draft, [state]: v, [district]: "", [city]: "", [postal]: "" });
      } else if (key === district && !custom[key]) {
        customDistrict({ ...custom, [key]: v === "__other" });
        setDraft({
          ...draft,
          [key]: v === "__other" ? "" : v,
          [city]: v === "__other" ? "" : cityFromDistrict(v),
          [postal]: "",
        });
      } else setDraft({ ...draft, [key]: v });
    };
    const props = {
      className: "rn-field mt-1.5 min-w-0 !py-2.5 font-normal",
      disabled: save.isPending,
      "data-testid": "profile-" + key + "-input",
      value: val,
      name: key,
    };
    const issue =
      !val && checked.includes(step) && saved?.missing.includes(key)
        ? "Required for admission"
        : val &&
          (pin && !PIN_RE.test(val)
            ? "Enter a six-digit PIN code"
            : type === "tel" && !/^\+?[0-9]{7,15}$/.test(val.replace(/[ ()-]/g, ""))
              ? "Enter 7 to 15 digits"
              : saved?.missing.includes(key) && draft[key] === undefined
                ? "Check this value"
                : "");
    return (
      <div key={key} className={key.endsWith("address") ? "min-w-0 sm:col-span-2" : "min-w-0"}>
        <label className="block text-sm font-medium">
          {label}
          {options && !custom[key] ? (
            <select
              {...props}
              disabled={props.disabled || (key === district && !value(state))}
              onChange={(e) => change(e.target.value)}
            >
              <option value="">
                {key === district && !value(state) ? "Select a state first" : "Select " + label.toLowerCase()}
              </option>
              {options.map((v) => (
                <option key={v} value={v}>
                  {v}
                </option>
              ))}
              {key === district && <option value="__other">Other district…</option>}
            </select>
          ) : (
            <input
              {...props}
              type={type ?? "text"}
              maxLength={pin ? 6 : key.endsWith("address") ? 350 : 120}
              inputMode={pin ? "numeric" : undefined}
              list={key === city ? city + "-list" : undefined}
              placeholder={
                key === "course"
                  ? "e.g. B.Tech, Computer Science"
                  : pin
                    ? "6 digits"
                    : key === city
                      ? "Choose or enter city"
                      : undefined
              }
              onChange={(e) => change(pin ? e.target.value.replace(/\D/g, "") : e.target.value)}
            />
          )}
          {issue && <small className="text-amber-800">{issue}</small>}
        </label>
        {key === district && custom[key] && (
          <button
            type="button"
            className="text-xs text-violet-brand"
            onClick={() => customDistrict({ ...custom, [key]: false })}
          >
            Choose from list
          </button>
        )}
        {key === city && (
          <datalist id={city + "-list"}>
            {[...new Set(districtOptions(value(state)).map(cityFromDistrict))].map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
        )}
      </div>
    );
  }
  const save = useMutation({
    mutationFn: () => apiPatch<Profile>("/me", draft),
    onSuccess: async (profile) => {
      queryClient.setQueryData(["me"], (old: object | undefined) => ({ ...old, profile }));
      setDraft({});
      const status = await info.refetch();
      if (status.data?.missing.some((k) => section.fields.some(([name]) => k === name))) {
        markChecked((values) => [...new Set([...values, step])]);
        panel.current?.scrollIntoView({ block: "start" });
        toast.info("Progress saved. Check the remaining fields in this section.");
      } else {
        toast.success("Profile saved");
        if (section.fields.length) setStep(step + 1);
      }
    },
    onError: (e) => toast.error(errMsg(e)),
  });
  const upload = useMutation({
    mutationFn: ({ key, file, type }: { key: string; file: File; type: string }) =>
      apiUpload("/student/documents", file, { kind: key, document_type: type }),
    onSuccess: async (_, input) => {
      if (input.key === "photo") {
        queryClient.invalidateQueries({ queryKey: ["me"] });
        setRev((n) => n + 1);
      }
      await info.refetch();
      toast.success("Document saved", { id: "student-file" });
    },
    onError: (e) => toast.error(uploadError(e)),
  });
  const dirty = Object.keys(draft).length > 0;
  const ready = saved?.ready && !dirty && !upload.isPending;
  const documents = (
    <div className="mt-5 rounded-lg border border-line">
      <div className="rounded-t-lg bg-slate-50 px-4 py-3">
        <h3 className="flex items-center gap-2 text-sm font-semibold">
          <FileCheck2 size={16} className="text-blue-700" />{" "}
          {step === 4 ? "Document checklist" : section.name + " documents"}
        </h3>
        <p className="mt-1 text-xs leading-5 text-ink-2">
          JPG, PNG or WebP up to 5 MB. PDFs are accepted for IDs and proof of address.
        </p>
      </div>
      <div className="divide-y divide-line">
        {docs
          .filter(([k]) => section.files.includes(k))
          .map(([key, label, Icon]) => {
            const exists = saved?.documents.includes(key);
            const type = selected[key] ?? saved?.types[key] ?? "";
            const allowed =
              "image/jpeg,image/png,image/webp" +
              (["photo", "signature"].includes(key) ? "" : ",application/pdf");
            return (
              <div
                key={key}
                className="grid items-center gap-3 p-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]"
              >
                <div className="flex items-center gap-2">
                  <Icon
                    className={exists ? "shrink-0 text-emerald-700" : "shrink-0 text-blue-700"}
                    size={19}
                  />
                  <div>
                    <div className="text-sm font-medium">{label}</div>
                    <div className={"text-xs " + (exists ? "text-emerald-700" : "text-ink-2")}>
                      {exists
                        ? "Saved" + (saved?.types[key] ? " · " + saved.types[key] : "")
                        : key === "address"
                          ? "Optional"
                          : "Required"}
                    </div>
                  </div>
                </div>
                <select
                  className="rn-field min-w-0 !text-xs"
                  aria-label={label + " type"}
                  disabled={upload.isPending || !saved}
                  value={type}
                  onChange={(e) => selectType({ ...selected, [key]: e.target.value })}
                >
                  <option value="">Select document type</option>
                  {saved?.options[key]?.map((t) => (
                    <option key={t}>{t}</option>
                  ))}
                </select>
                <div className="flex items-center gap-2">
                  {exists && (
                    <a
                      href={"/api/student/documents/" + key}
                      target="_blank"
                      rel="noreferrer"
                      className="text-xs font-medium text-violet-brand"
                    >
                      View
                    </a>
                  )}
                  <label
                    className={
                      "btn-outline !px-3 !py-2 text-xs focus-within:ring-2 " +
                      (!type || upload.isPending ? "cursor-not-allowed opacity-50" : "cursor-pointer")
                    }
                  >
                    <Upload size={15} />
                    {upload.isPending && upload.variables.key === key
                      ? "Saving…"
                      : exists
                        ? "Replace"
                        : "Upload"}
                    <input
                      className="sr-only"
                      type="file"
                      aria-label={label}
                      accept={allowed}
                      disabled={!type || upload.isPending || !saved}
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        e.target.value = "";
                        if (!file) return;
                        if (
                          file.size > 5242880 ||
                          !file.size ||
                          (file.type && !allowed.split(",").includes(file.type))
                        )
                          return toast.error("Check the document format and 5 MB limit");
                        upload.mutate({ key, file, type });
                      }}
                    />
                  </label>
                </div>
              </div>
            );
          })}
      </div>
      {upload.isError && (
        <p role="alert" className="px-4 pb-3 text-sm text-red-700">
          {uploadError(upload.error)}
        </p>
      )}
    </div>
  );
  return (
    <div className="mx-auto max-w-6xl space-y-4 sm:space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">My profile</h1>
          <p className="mt-1 hidden text-sm text-ink-2 sm:block">
            Keep your details ready for hostel admission.
          </p>
        </div>
        <Link className="btn-outline !px-3 !py-2 text-xs sm:text-sm" to="/student/roommates">
          <UsersRound size={16} /> Roommate quiz
        </Link>
      </header>
      <div className="grid items-start gap-5 lg:grid-cols-[286px_minmax(0,1fr)]">
        <aside className="card-soft overflow-hidden" data-testid="profile-banner">
          <div className="relative hidden h-20 overflow-hidden lg:block bg-gradient-to-r from-[#132e50] to-[#2366ad]">
            <House
              size={112}
              strokeWidth={1}
              className="absolute -bottom-6 right-4 -rotate-6 text-white/15"
            />
          </div>
          <div className="relative p-3 lg:px-5 lg:pb-5 lg:pt-0">
            <div className="flex items-center gap-3 lg:block">
              <div className="grid shrink-0 size-14 lg:-mt-10 lg:size-20 place-items-center overflow-hidden rounded-full border-4 border-white bg-blue-100 text-xl font-semibold text-blue-800">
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
              <div className="min-w-0">
                <h2
                  className="lg:mt-3 break-words text-base lg:text-lg font-semibold"
                  data-testid="profile-name"
                >
                  {p.full_name}
                </h2>
                <p className="break-all text-xs text-ink-2">{p.email}</p>
              </div>
            </div>
            <div className="my-3 lg:my-5">
              <div className="mb-2 flex justify-between text-xs font-medium">
                <span>{ready ? "Ready for admission" : "Profile progress"}</span>
                <span>{saved ? percent + "%" : "—"}</span>
              </div>
              <div
                role="progressbar"
                aria-label="Saved profile completion"
                aria-valuenow={percent}
                className="h-1.5 overflow-hidden rounded-full bg-slate-100"
              >
                <div
                  className={
                    "h-full rounded-full transition-all " + (ready ? "bg-emerald-600" : "bg-[#1765c0]")
                  }
                  style={{ width: percent + "%" }}
                />
              </div>
            </div>
            {saved && (
              <p className="-mt-3 mb-4 hidden text-xs text-ink-2 lg:block">
                {saved.completed} of {saved.total} required details and files saved
              </p>
            )}
            <nav className="grid grid-cols-5 gap-0.5 lg:grid-cols-1 lg:gap-1" aria-label="Profile sections">
              {sections.map(({ icon: Icon, name }, i) => (
                <button
                  key={name}
                  type="button"
                  data-testid={"profile-tab-" + name.toLowerCase()}
                  aria-current={step === i ? "step" : undefined}
                  disabled={save.isPending}
                  className={
                    "relative flex flex-col lg:flex-row items-center justify-center lg:justify-start gap-1 lg:gap-2 rounded-lg lg:px-2 py-2 lg:py-3 text-left text-[11px] font-medium sm:text-sm " +
                    (step === i ? "bg-blue-50 text-blue-800" : "text-ink-2 hover:bg-lav-3")
                  }
                  onClick={() => setStep(i)}
                >
                  <Icon size={16} />
                  <span className="hidden sm:inline">{name}</span>
                  <span className="sm:hidden">{i === 1 ? "Study" : i === 4 ? "Files" : name}</span>
                  {complete[i] ? (
                    <CheckCircle2
                      size={15}
                      aria-label="Complete"
                      className="absolute top-1 right-0 size-3 lg:static lg:size-4 lg:ml-auto text-emerald-600"
                    />
                  ) : (
                    <Circle
                      size={14}
                      aria-label="Incomplete"
                      className="ml-auto hidden text-slate-300 lg:block"
                    />
                  )}
                </button>
              ))}
            </nav>
            {p.college_city && (
              <Link
                className="mt-2 lg:mt-4 flex items-center gap-2 rounded-lg bg-blue-50 px-3 py-2 lg:py-3 text-xs font-medium text-blue-800"
                to={
                  "/explore?" +
                  new URLSearchParams({ city: p.college_city, pincode: p.college_pincode || "" })
                }
              >
                <MapPin size={17} className="shrink-0" />
                Hostels near campus · {p.college_pincode || p.college_city}{" "}
                <ArrowRight className="ml-auto shrink-0" size={15} />
              </Link>
            )}
          </div>
        </aside>
        <main className="min-w-0 space-y-4">
          {info.isError && (
            <div role="alert" className="rounded-lg bg-amber-50 p-4 text-sm text-amber-900">
              {info.error instanceof ApiError && info.error.status === 404
                ? incompatible
                : errMsg(info.error, "Couldn’t load your profile. Check the connection.")}{" "}
              <button className="font-medium underline" onClick={() => info.refetch()}>
                Retry profile check
              </button>
            </div>
          )}
          {ready && (
            <div className="flex flex-wrap items-center gap-2 rounded-lg bg-emerald-50 p-3 text-xs sm:text-sm text-emerald-900">
              <BadgeCheck size={20} />
              <span className="hidden sm:inline">All required details and files are saved.</span>
              <span className="sm:hidden">Profile complete</span>
              <Link className="ml-auto font-semibold" to={dest}>
                {back ? "Return to booking" : "My Stay"} →
              </Link>
            </div>
          )}
          <section ref={panel} tabIndex={-1} className="card-soft scroll-mt-20 p-4 outline-none sm:p-7">
            <div className="mb-5 flex items-center gap-3 border-b border-line pb-5">
              <span className="grid size-11 shrink-0 place-items-center rounded-lg bg-blue-50 text-blue-700">
                <section.icon size={22} />
              </span>
              <div>
                <h2 className="text-lg font-semibold">
                  {section.name}
                  {step === 0 ? " details" : ""}
                </h2>
                <p className="mt-1 text-sm leading-5 text-ink-2">{section.hint}</p>
              </div>
            </div>
            {info.isLoading ? (
              <Loading label="Loading profile" layout="fields" className="py-5" />
            ) : (
              saved && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (save.isPending || upload.isPending) return;
                    if (dirty) save.mutate();
                    else if (step < 4) setStep(step + 1);
                  }}
                >
                  <div className="grid gap-4 sm:grid-cols-2">
                    {section.fields.filter(([k]) => !k.startsWith("alternate_")).map(field)}
                    {step === 0 && (
                      <>
                        <label className="min-w-0 text-sm font-medium">
                          Sign-in email
                          <input
                            readOnly
                            className="rn-field mt-1.5 !bg-slate-50 !py-2.5 font-normal"
                            value={p.email}
                          />
                        </label>
                        <label className="text-sm font-medium sm:col-span-2">
                          Medical notes or allergies{" "}
                          <span className="font-normal text-ink-2">(optional, private)</span>
                          <textarea
                            maxLength={1000}
                            className="rn-field mt-1.5 font-normal"
                            value={value("medical_notes")}
                            onChange={(e) => setDraft({ ...draft, medical_notes: e.target.value })}
                          />
                        </label>
                      </>
                    )}
                    {step === 3 && (
                      <>
                        <button
                          type="button"
                          className="text-left text-sm font-medium text-violet-brand sm:col-span-2"
                          onClick={() => {
                            if (backup)
                              setDraft({
                                ...draft,
                                alternate_name: "",
                                alternate_phone: "",
                                alternate_relation: "",
                              });
                            showBackup(!backup);
                          }}
                        >
                          {backup ? "Remove second guardian" : "+ Add another guardian (optional)"}
                        </button>
                        {backup && section.fields.filter(([k]) => k.startsWith("alternate_")).map(field)}
                      </>
                    )}
                  </div>
                  {documents}
                  <footer className="mt-5 flex flex-wrap items-center justify-between gap-3">
                    <span aria-live="polite" className="text-xs text-ink-2">
                      {dirty
                        ? "Unsaved changes"
                        : complete[step]
                          ? "Section complete"
                          : "Step " + (step + 1) + " of 5"}
                    </span>
                    {dirty || step < 4 ? (
                      <button
                        className="btn-pill"
                        data-testid="profile-save-button"
                        disabled={save.isPending || upload.isPending}
                      >
                        {save.isPending
                          ? "Saving…"
                          : dirty
                            ? step === 4
                              ? "Save details"
                              : "Save & continue"
                            : "Continue"}
                        <ArrowRight size={16} />
                      </button>
                    ) : (
                      !ready && (
                        <button
                          className="btn-outline"
                          type="button"
                          onClick={() => {
                            markChecked([0, 1, 2, 3]);
                            setStep(
                              Math.max(
                                0,
                                complete.findIndex((x) => !x),
                              ),
                            );
                          }}
                        >
                          Review missing details
                        </button>
                      )
                    )}
                  </footer>
                </form>
              )
            )}
          </section>
          <div className="flex gap-3 rounded-lg border border-line bg-lav-3 p-4 text-xs leading-5 text-ink-2">
            <LockKeyhole size={17} className="mt-0.5 shrink-0" />
            <div>
              <strong className="block text-sm text-ink">Who can see my documents?</strong>Only you and the
              owner you share them with for admission. The owner can see the blood group and contacts you
              submit for emergencies. Roommates see only your name, bed and education. Replacements apply to
              future submissions.
            </div>
          </div>
          {step !== 4 && saved && (
            <button
              onClick={() => setStep(4)}
              className="flex items-center gap-2 text-sm font-medium text-violet-brand"
            >
              <FileText size={16} />
              {requiredCount} of 5 required files saved <ArrowRight size={15} />
            </button>
          )}
        </main>
      </div>
    </div>
  );
}
