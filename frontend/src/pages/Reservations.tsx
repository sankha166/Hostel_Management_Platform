import { useState, useEffect } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient, useMutation } from "@tanstack/react-query";
import {
  CalendarDays,
  ArrowRight,
  ShieldCheck,
  RefreshCw,
  BedDouble,
} from "lucide-react";
import { toast } from "sonner";
import { apiGet, apiPost, apiPut, errMsg } from "@/lib/api";
import { inr } from "@/lib/format";
import { useMe } from "@/lib/useMe";

type Offer = {
  version: string;
  deposit: number;
  extras: number;
  setup: number;
  terms: string;
  enabled: boolean;
};
type Room = Offer & {
  name: string;
  city: string;
  number: string;
  room_type: string;
  free: number;
  rent: number;
  room_id: string;
  property_id: string;
  verified?: string;
};
type Booking = {
  id: string;
  status: string;
  name: string;
  number: string;
  student: string;
  arrival: string;
  expires: string;
  rent: number;
  quote: Offer;
  student_arrival?: string;
  owner_arrival?: string;
};
type Property = {
  id: string;
  name: string;
  eligible: boolean;
  status: string;
  offer?: Offer;
};
type Case = {
  id: string;
  subject: string;
  kind: string;
  status: string;
  reason?: string;
  attempts: number;
  expires?: string;
};
type Data = {
  refunds: { session_id: string; ref_id: string; amount: number }[];
  role: "owner" | "student" | "admin";
  mode: string;
  today: string;
  properties: Property[];
  rooms: Room[];
  cases: Case[];
  reservations: Booking[];
};
const panel = "card-soft min-w-0 p-5 sm:p-6 space-y-4";
const input =
  "block w-full min-w-0 mt-1 rounded-xl border border-line bg-white p-3 text-sm text-ink";
const action = "btn-pill disabled:opacity-50 disabled:cursor-not-allowed";
const dateText = (s: string) =>
  new Date(s).toLocaleDateString("en-IN", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
const live = (r: Booking) => ["held", "reserved"].includes(r.status);

function Price({ rent, q }: { rent: number; q: Offer }) {
  return (
    <dl className="space-y-2 rounded-2xl bg-lav-3 p-4 text-sm">
      {Object.entries({
        "Bed rent": rent,
        "Monthly extras": q.extras,
        "Refundable deposit": q.deposit,
        "One-time setup": q.setup,
      }).map(([k, v]) => (
        <div key={k} className="flex justify-between gap-2 text-ink-2">
          <dt>{k}</dt>
          <dd>{inr(v)}</dd>
        </div>
      ))}
      <div className="flex justify-between gap-2 border-t border-line pt-3 font-bold">
        <dt>Due at move-in</dt>
        <dd>{inr(rent + q.extras + q.setup + q.deposit)}</dd>
      </div>
      <div className="flex justify-between gap-2">
        <dt>Then monthly</dt>
        <dd>{inr(rent + q.extras)}</dd>
      </div>
    </dl>
  );
}

function Countdown({ expires }: { expires: string }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const left = Math.max(0, Math.ceil((Date.parse(expires) - now) / 1000));
  return (
    <p className="font-bold text-violet-brand tabular-nums">
      {left
        ? "Held for " +
          Math.floor(left / 60) +
          ":" +
          String(left % 60).padStart(2, "0")
        : "Hold expired"}
    </p>
  );
}

export function Reservations() {
  const { data: me } = useMe();
  const client = useQueryClient();
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState("");
  const [budget, setBudget] = useState("");
  const [arrival, setArrival] = useState("");
  const [agreed, setAgreed] = useState("");
  const [cancel, setCancel] = useState("");
  const [history, setHistory] = useState(false);
  const query = useQuery({
    queryKey: ["reservations", me?.profile.user_id],
    queryFn: () => apiGet<Data>("/reservations"),
    refetchInterval: 15000,
  });
  const mutation = useMutation({
    mutationFn: ({
      path,
      body,
      put,
    }: {
      path: string;
      body?: unknown;
      put?: boolean;
    }) => (put ? apiPut(path, body) : apiPost(path, body)),
    onSuccess: async () => {
      setCancel("");
      setAgreed("");
      await client.invalidateQueries();
      toast.success("Changes saved");
      window.scrollTo({ top: 0, behavior: "smooth" });
    },
    onError: (e) => {
      toast.error(errMsg(e));
      void query.refetch();
    },
  });
  const busy = mutation.isPending;
  const data = query.data;
  if (!data)
    return (
      <div className={panel} role="status">
        {query.isError ? (
          <>
            <p>{errMsg(query.error)}</p>
            <button className={action} onClick={() => query.refetch()}>
              Try again
            </button>
          </>
        ) : (
          "Checking availability…"
        )}
      </div>
    );
  const { role, properties, cases, reservations, rooms, today } = data;
  const student = role === "student",
    owner = role === "owner";
  const current = reservations.filter(live);
  const visible = reservations.filter((r) => (history ? !live(r) : live(r)));
  const pid = params.get("property");
  const filtered = rooms
    .filter(
      (r) =>
        (!pid || r.property_id === pid) &&
        [r.name, r.city, r.number, r.room_type]
          .join(" ")
          .toLowerCase()
          .includes(search.toLowerCase()) &&
        (!budget || r.rent + r.extras <= Number(budget)),
    )
    .sort(
      (a, b) =>
        (b.free > 0 ? 1 : 0) - (a.free > 0 ? 1 : 0) ||
        a.rent + a.extras - b.rent - b.extras,
    );
  const date = arrival || today;
  const max = new Date(Date.parse(today) + 60 * 86400000)
    .toISOString()
    .slice(0, 10);
  return (
    <div className="mx-auto max-w-6xl space-y-7 pb-16 text-ink">
      <header className="rounded-3xl bg-[#132f50] p-6 text-white sm:p-8">
        <div className="flex items-center justify-between gap-2">
          <span className="flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-[#9fe7cf]">
            <CalendarDays size={17} />{" "}
            {student
              ? "Plan your move"
              : owner
                ? "Host workspace"
                : "Platform operations"}
          </span>
          <button
            aria-label="Refresh data"
            className="rounded-full border border-white/30 p-2"
            onClick={() => query.refetch()}
          >
            <RefreshCw
              size={16}
              className={query.isFetching ? "animate-spin" : ""}
            />
          </button>
        </div>
        <h1 className="mt-4 text-3xl font-bold tracking-tight">
          {student
            ? "Find your next room"
            : owner
              ? "Reservations & pricing"
              : "Operations"}
        </h1>
        <p className="mt-2 max-w-xl text-sm leading-6 text-blue-100">
          {student
            ? "Compare the full cost. Hold a bed for 10 minutes, then reserve for free and pay at check-in."
            : owner
              ? "Set your charges, track verification and confirm arrivals with residents."
              : "Monitor verification delays and coordinate arrivals across properties."}
        </p>
        <div className="mt-6 flex flex-wrap gap-x-8 gap-y-3 text-sm">
          {(student
            ? [
                [rooms.reduce((n, r) => n + r.free, 0), "Available beds"],
                [current.length, "Open reservations"],
              ]
            : [
                [current.length, "Open reservations"],
                [
                  properties.filter((p) => p.eligible).length,
                  "Live properties",
                ],
                [
                  cases.filter((c) => c.status === "blocked").length,
                  "Delayed checks",
                ],
              ]
          ).map(([n, t]) => (
            <div key={t}>
              <strong className="mr-2 text-xl">{n}</strong>
              {t}
            </div>
          ))}
        </div>
      </header>
      {query.isError && (
        <p role="alert">Refresh failed. Figures may be out of date.</p>
      )}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-xl font-bold">
            {history ? "History" : "Reservations"}
          </h2>
          <button
            className="text-sm font-bold text-violet-brand"
            onClick={() => setHistory(!history)}
          >
            {history ? "Show open" : "View history"}
          </button>
        </div>
        {!visible.length && (
          <p className={panel}>
            No {history ? "past" : "open"} reservations.{" "}
            {student && (
              <Link className="font-bold text-violet-brand" to="/explore">
                Explore all hostels →
              </Link>
            )}
          </p>
        )}
        <div className="grid gap-4 lg:grid-cols-2">
          {visible.map((r) => {
            const arrived = student ? r.student_arrival : r.owner_arrival;
            return (
              <article key={r.id} className={panel}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-bold">
                    {r.name} · Room {r.number}
                  </h3>
                  <span className="rounded-full bg-lav-3 px-3 py-1 text-xs font-semibold capitalize">
                    {r.status.replace("_", " ")}
                  </span>
                </div>
                <p className="text-sm">
                  {!student && r.student + " · "}Move-in {dateText(r.arrival)}
                </p>
                {r.status === "held" && <Countdown expires={r.expires} />}
                <Price rent={r.rent} q={r.quote} />
                <p className="whitespace-pre-wrap break-words text-sm">
                  {r.quote.terms}
                </p>
                {student && r.status === "held" && (
                  <>
                    <label className="flex items-start gap-2 text-sm">
                      <input
                        type="checkbox"
                        className="mt-1"
                        checked={agreed === r.id}
                        onChange={(e) =>
                          setAgreed(e.target.checked ? r.id : "")
                        }
                      />
                      I accept these charges and house rules. Cancellation is
                      free before check-in.
                    </label>
                    <button
                      disabled={
                        busy ||
                        agreed !== r.id ||
                        Date.parse(r.expires) <= Date.now()
                      }
                      className={action}
                      onClick={() =>
                        mutation.mutate({
                          path: "/booking-holds/" + r.id + "/checkout",
                          body: { accept: true },
                        })
                      }
                    >
                      Confirm reservation
                    </button>
                  </>
                )}
                {r.status === "reserved" && (
                  <>
                    <p className="text-sm">
                      Arrival · Student {r.student_arrival ? "✓" : "pending"} ·
                      Owner {r.owner_arrival ? "✓" : "pending"}
                    </p>
                    {role !== "admin" && (
                      <div className="flex flex-wrap gap-3">
                        <button
                          className={action}
                          disabled={busy || !!arrived || r.arrival > today}
                          onClick={() =>
                            mutation.mutate({
                              path: "/reservations/" + r.id + "/arrival",
                            })
                          }
                        >
                          {arrived
                            ? "Waiting for the other party"
                            : r.arrival > today
                              ? "Opens on move-in day"
                              : student
                                ? "I’ve moved in"
                                : "Confirm resident arrival"}
                        </button>
                        <Link className="btn-soft" to="/messages">
                          Messages
                        </Link>
                      </div>
                    )}
                  </>
                )}
                {student && r.status === "checked_in" && (
                  <Link className="btn-soft" to="/student/stay">
                    View stay & bills
                  </Link>
                )}
                {live(r) &&
                  (cancel === r.id ? (
                    <div className="flex flex-wrap items-center gap-3 text-sm">
                      Release this bed?{" "}
                      <button
                        className="font-bold text-red-700"
                        disabled={busy}
                        onClick={() =>
                          mutation.mutate({
                            path: "/reservations/" + r.id + "/cancel",
                          })
                        }
                      >
                        Yes, cancel
                      </button>
                      <button onClick={() => setCancel("")}>Keep it</button>
                    </div>
                  ) : (
                    <button
                      className="text-sm font-semibold text-red-700"
                      onClick={() => setCancel(r.id)}
                    >
                      Cancel {r.status === "held" ? "hold" : "reservation"}
                    </button>
                  ))}
              </article>
            );
          })}
        </div>
      </section>
      {student && (
        <section className="space-y-4">
          <h2 className="text-xl font-bold">Instant reservations</h2>
          <div className="grid gap-3 text-sm font-semibold sm:grid-cols-3">
            <label>
              Hostel or city
              <input
                className={input}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search rooms"
              />
            </label>
            <label>
              Monthly budget (₹)
              <input
                className={input}
                type="number"
                min="0"
                placeholder="Any amount"
                value={budget}
                onChange={(e) => setBudget(e.target.value)}
              />
            </label>
            <label>
              Move-in date
              <input
                className={input}
                type="date"
                min={today}
                max={max}
                value={date}
                onChange={(e) => setArrival(e.target.value)}
              />
            </label>
          </div>
          {pid && (
            <button className="btn-soft" onClick={() => setParams({})}>
              Show all properties
            </button>
          )}
          {!filtered.length && (
            <p className={panel}>
              No instant rooms match.{" "}
              <Link to="/explore" className="font-semibold text-violet-brand">
                Browse request-based stays
              </Link>
            </p>
          )}
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {filtered.map((r) => (
              <article key={r.room_id} className={panel}>
                <div className="flex items-center gap-2 text-sm text-ink-2">
                  <BedDouble size={18} />
                  {r.city} · {r.free} beds left
                </div>
                <Link
                  className="flex items-center justify-between gap-2 text-lg font-bold"
                  to={"/property/" + r.property_id}
                >
                  {r.name}
                  <ArrowRight size={18} />
                </Link>
                <p className="capitalize">
                  Room {r.number} · {r.room_type}
                </p>
                {r.verified && (
                  <p className="flex gap-1 text-xs">
                    <ShieldCheck size={15} />
                    Authority checked until {dateText(r.verified)}
                  </p>
                )}
                <Price rent={r.rent} q={r} />
                <details className="break-words text-sm">
                  <summary className="cursor-pointer font-bold">
                    House rules
                  </summary>
                  {r.terms}
                </details>
                <button
                  className={action + " w-full"}
                  disabled={
                    busy ||
                    !r.free ||
                    !!current.length ||
                    date < today ||
                    date > max
                  }
                  onClick={() => {
                    setHistory(false);
                    mutation.mutate({
                      path: "/booking-holds",
                      body: {
                        room_id: r.room_id,
                        arrival: date,
                        version: r.version,
                        key: crypto.randomUUID(),
                      },
                    });
                  }}
                >
                  {!r.free
                    ? "Sold out"
                    : current.length
                      ? "One reservation at a time"
                      : "Hold for 10 minutes"}
                </button>
              </article>
            ))}
          </div>
        </section>
      )}
      {!student && (
        <section className={panel}>
          <h2 className="text-xl font-bold">
            Verification ·{" "}
            {data.mode === "provider" ? "Remote checks" : "Staff review"}
          </h2>
          {!cases.length && <p>No remote checks yet.</p>}
          {data.refunds.map((x) => (
            <p
              key={x.session_id}
              className="break-all rounded-lg bg-amber-50 p-3 text-sm text-amber-900"
            >
              Reconcile duplicate payment · {inr(x.amount)} · Invoice {x.ref_id}{" "}
              · Session {x.session_id}
            </p>
          ))}
          {owner &&
            data.mode === "provider" &&
            !cases.some((c) => c.kind === "owner") &&
            ["pending", "verified"].includes(me?.profile.kyc_status || "") && (
              <button
                disabled={busy}
                className="btn-soft"
                onClick={() =>
                  mutation.mutate({ path: "/owner/verification/renew" })
                }
              >
                Reopen legacy profile for remote verification
              </button>
            )}
          {cases.map((c) => (
            <div
              className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-3 text-sm"
              key={c.id}
            >
              <div>
                <b>
                  {properties.find((p) => p.id === c.subject)?.name ||
                    (c.kind === "owner"
                      ? "Operator identity"
                      : "Property")}{" "}
                  · {c.id.slice(0, 8)}
                </b>
                <p className="mt-1 capitalize">
                  {c.status} · {c.attempts} attempts
                </p>
                {c.reason && <p>{c.reason}</p>}
                {c.expires && <p>Valid until {dateText(c.expires)}</p>}
              </div>
              {!owner && c.status === "blocked" && (
                <button
                  className="btn-soft"
                  disabled={busy}
                  onClick={() =>
                    mutation.mutate({
                      path: "/admin/verifications/" + c.id + "/retry",
                    })
                  }
                >
                  Retry check
                </button>
              )}
            </div>
          ))}
          <Link className="btn-soft" to={owner ? "/owner/profile" : "/admin"}>
            {owner ? "Profile & evidence" : "Control center"}
          </Link>
        </section>
      )}
      {owner && (
        <section className="space-y-4">
          <h2 className="text-xl font-bold">Instant booking settings</h2>
          <p className="text-sm">
            Enable for all active rooms in a property. Beds are removed from
            availability immediately. Students may cancel for free before
            check-in. Save to accept these conditions.
          </p>
          {!properties.length && (
            <Link className="btn-pill" to="/owner/properties/new">
              Add a hostel
            </Link>
          )}
          {properties.map((p) => (
            <article key={p.id + (p.offer?.version || "")} className={panel}>
              <Link className="font-bold" to={"/owner/properties/" + p.id}>
                {p.name} →
              </Link>
              {!p.eligible ? (
                <p>
                  Complete verification or resolve suspension before enabling
                  instant booking.
                </p>
              ) : (
                <form
                  className="space-y-4 text-sm"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const f = new FormData(e.currentTarget);
                    mutation.mutate({
                      path: "/owner/offers/" + p.id,
                      put: true,
                      body: {
                        enabled: f.has("enabled"),
                        deposit: Number(f.get("deposit")),
                        extras: Number(f.get("extras")),
                        setup: Number(f.get("setup")),
                        terms: f.get("terms"),
                      },
                    });
                  }}
                >
                  <div className="grid gap-3 md:grid-cols-3">
                    {(["extras", "deposit", "setup"] as const).map(
                      (field, i) => (
                        <label key={field}>
                          {
                            [
                              "Monthly extras",
                              "Refundable deposit",
                              "One-time setup",
                            ][i]
                          }{" "}
                          (₹)
                          <input
                            className={input}
                            name={field}
                            required
                            type="number"
                            min="0"
                            max={i === 1 ? 1000000 : 100000}
                            defaultValue={p.offer?.[field] ?? 0}
                          />
                        </label>
                      ),
                    )}
                  </div>
                  <label className="block">
                    House rules and included services
                    <textarea
                      required
                      minLength={8}
                      maxLength={1200}
                      className={input}
                      name="terms"
                      placeholder="Include food, utilities, notice and deposit return terms"
                      defaultValue={p.offer?.terms}
                    />
                  </label>
                  <label className="flex gap-2">
                    <input
                      name="enabled"
                      type="checkbox"
                      defaultChecked={p.offer?.enabled}
                    />
                    Accept instant reservations
                  </label>
                  <button disabled={busy} className={action}>
                    Save pricing & terms
                  </button>
                </form>
              )}
            </article>
          ))}
        </section>
      )}
    </div>
  );
}
