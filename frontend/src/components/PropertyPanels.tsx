import { useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { useQuery, useMutation } from "@tanstack/react-query";
import {
  Bed,
  Building2,
  Users,
  IndianRupee,
  TrendingUp,
  Clock,
  MapPin,
  Plus,
  Pencil,
  Trash2,
  Star,
} from "lucide-react";
import { toast } from "sonner";
import { apiGet, apiPost, apiPatch, apiDelete, errMsg } from "@/lib/api";
import { queryClient } from "@/lib/queryClient";
import type {
  OwnerProperty,
  OwnerPropertyDetail,
  Room,
  Stay,
  Complaint,
  Payment,
  Booking,
} from "@/lib/types";
import { inr, FALLBACK_IMG } from "@/lib/format";
import { Dialog, DialogContent, DialogTitle } from "./ui/dialog";

const SAMPLE_OWNER_PROPERTIES: OwnerProperty[] = [
  {
    id: "sample-owner-1",
    name: "Sunrise Boys Hostel",
    type: "hostel",
    city: "Kolkata",
    address: "12 Lake Road, Ballygunge",
    state: "West Bengal",
    district: "Kolkata",
    pincode: "700019",
    lat: 22.5261, lng: 88.3639,
    amenities: ["Wi-Fi", "Laundry", "CCTV", "Water Purifier", "Power Backup"],
    images: ["https://images.unsplash.com/photo-1555854877-bab0e564b8d5?auto=format&fit=crop&w=800&q=80"],
    rating: 4.5, reviews_count: 38,
    price_from: 5500,
    owner_name: "Rajan Mehta",
    meals_available: true,
    gender_policy: "male",
    status: "active",
    recommended_for: "students",
    occupancy_types: ["single", "double"],
    beds_available: 4,
    description: "A well-maintained boys hostel near Ballygunge, with clean rooms and home-cooked food.",
    landmark: "Near Ballygunge Phari",
    maps_url: "",
    contact_name: "Rajan Mehta",
    contact_phone: "9800000001",
    contact_email: "rajan@example.com",
    room_configs: [],
    collected: 72000,
    due: 5500,
    listed: true,
    review_note: "",
    rooms_count: 10,
    beds_total: 24,
    beds_occupied: 20,
    occupancy: 83,
  },
  {
    id: "sample-owner-2",
    name: "Green Leaf PG for Girls",
    type: "pg",
    city: "Bangalore",
    address: "7 BTM 2nd Stage, Near Forum Mall",
    state: "Karnataka",
    district: "Bangalore Urban",
    pincode: "560076",
    lat: 12.9165, lng: 77.6101,
    amenities: ["Wi-Fi", "AC", "Housekeeping", "Security", "Gym"],
    images: ["https://images.unsplash.com/photo-1522708323590-d24dbb6b0267?auto=format&fit=crop&w=800&q=80"],
    rating: 4.7, reviews_count: 61,
    price_from: 8000,
    owner_name: "Priya Nair",
    meals_available: false,
    gender_policy: "female",
    status: "active",
    recommended_for: "students",
    occupancy_types: ["single", "double", "triple"],
    beds_available: 7,
    description: "Premium PG accommodation for working women and students in BTM Layout.",
    landmark: "Near Forum Mall",
    maps_url: "",
    contact_name: "Priya Nair",
    contact_phone: "9800000002",
    contact_email: "priya@example.com",
    room_configs: [],
    collected: 128000,
    due: 8000,
    listed: true,
    review_note: "",
    rooms_count: 14,
    beds_total: 32,
    beds_occupied: 25,
    occupancy: 78,
  },
  {
    id: "sample-owner-3",
    name: "Scholar's Den",
    type: "hostel",
    city: "Pune",
    address: "Plot 5, Kothrud, Near COEP",
    state: "Maharashtra",
    district: "Pune",
    pincode: "411038",
    lat: 18.5074, lng: 73.8077,
    amenities: ["Wi-Fi", "Study Room", "CCTV", "Mess", "Parking"],
    images: ["https://images.unsplash.com/photo-1543489822-c49534f3271f?auto=format&fit=crop&w=800&q=80"],
    rating: 4.3, reviews_count: 22,
    price_from: 6200,
    owner_name: "Suresh Patil",
    meals_available: true,
    gender_policy: "any",
    status: "active",
    recommended_for: "students",
    occupancy_types: ["double", "triple"],
    beds_available: 3,
    description: "Quiet, study-friendly hostel for engineering students near COEP campus.",
    landmark: "Near COEP College",
    maps_url: "",
    contact_name: "Suresh Patil",
    contact_phone: "9800000003",
    contact_email: "suresh@example.com",
    room_configs: [],
    collected: 55800,
    due: 12400,
    listed: true,
    review_note: "",
    rooms_count: 8,
    beds_total: 20,
    beds_occupied: 17,
    occupancy: 85,
  },
];

export const due = (p: Payment) => p.status === "pending" || p.status === "overdue";
export const category = (r: Room) => (r.room_type === "custom" && r.label ? r.label : r.room_type);
export function useAction(done?: () => void) {
  return useMutation({
    mutationFn: ({ run }: { run: () => Promise<unknown>; message: string }) => run(),
    onSuccess: (_, v) => {
      toast.success(v.message);
      done?.();
      queryClient.invalidateQueries();
    },
    onError: (e) => toast.error(errMsg(e)),
  });
}
export function Metrics({ items }: { items: [string, ReactNode][] }) {
  const icons = [Building2, Users, TrendingUp, IndianRupee, Clock, Bed];
  const tones = ["#6352c8", "#1765c0", "#08845c", "#097966", "#c34d49", "#ab6608"];
  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
      {items.map(([label, value], i) => {
        const Icon = icons[i];
        return (
          <div key={label} className="card-soft rn-stat fin-kpi min-w-0 p-4" style={{"--accent":tones[i]} as React.CSSProperties}>
            <span
              className="mb-4 grid size-10 place-items-center rounded-lg"
              style={{ background: tones[i] + "17", color: tones[i] }}
            >
              <Icon size={20} />
            </span>
            <p className="text-[clamp(1rem,1.45vw,1.45rem)] font-bold tracking-tight break-words tabular-nums">
              {value}
            </p>
            <p className="mt-1 text-[13px] text-ink-2">{label}</p>
          </div>
        );
      })}
    </div>
  );
}
export function Portfolio({ preview = false }: { preview?: boolean }) {
  const q = useQuery({
    queryKey: ["owner-props"],
    queryFn: () => apiGet<OwnerProperty[]>("/owner/properties"),
  });
  if (q.isLoading) return <div className="rn-loading mt-5 h-64" />;
  if (q.isError) return <button onClick={() => q.refetch()}>Couldn’t load properties. Retry</button>;
  const rows = q.data ?? [];
  const isSample = rows.length === 0;
  const displayRows = isSample ? SAMPLE_OWNER_PROPERTIES : rows;
  return (
    <section className="mt-6">
      {preview && (
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-semibold">Your properties</h2>
          <Link className="text-sm font-medium text-violet-brand" to="/owner/properties">
            View all →
          </Link>
        </div>
      )}
      {isSample && (
        <p className="mb-4 rounded-lg border border-border bg-lav-3 px-4 py-2.5 text-xs text-ink-2">
          Sample properties shown for reference — add your first property to get started.
        </p>
      )}
      <div
        className={
          "grid gap-5 " +
          (displayRows.length === 1 ? "" : displayRows.length === 2 ? "sm:grid-cols-2" : "sm:grid-cols-2 xl:grid-cols-3")
        }
      >
        {displayRows.slice(0, preview ? 3 : undefined).map((p) => (
          <Link
            key={p.id}
            className={
              "card-soft card-hover overflow-hidden " +
              (isSample ? "pointer-events-none opacity-75 " : "") +
              (displayRows.length === 1 ? "md:grid md:grid-cols-[40%_1fr]" : "")
            }
            data-testid={"owner-property-" + p.id}
            to={isSample ? "#" : "/owner/properties/" + p.id}
          >
            <div className="relative">
              <div className="grid aspect-[2/1] h-full w-full place-items-center bg-lav-2 text-violet-brand">
                <Building2 size={42} />
                {p.images[0] && (
                  <img
                    src={p.images[0]}
                    onError={(e) => (e.currentTarget.hidden = true)}
                    alt=""
                    className="absolute inset-0 h-full w-full object-cover"
                  />
                )}
              </div>
              <span className="absolute top-3 left-3 rounded-lg bg-violet-brand px-2 py-1 text-xs font-semibold text-white uppercase">
                {p.type}
              </span>
              {
                <span className="absolute top-3 right-3 flex items-center gap-1 rounded-lg bg-white px-2 py-1 text-xs">
                  <Star size={13} color="#db9200" />
                  {p.reviews_count ? p.rating.toFixed(1) + " (" + p.reviews_count + ")" : "No reviews"}
                </span>
              }
            </div>
            <div className="p-5">
              <h3 className="truncate text-lg font-semibold">{p.name}</h3>
              <div className="mt-1 flex items-center gap-1 text-sm text-ink-2">
                <MapPin size={14} />
                {p.city} · {p.rooms_count} {p.rooms_count === 1 ? "room" : "rooms"}{" "}
                <span className="ml-auto text-xs capitalize">
                  {p.status === "active" ? (!p.listed ? "Paused" : "Live") : p.status.replace("_", " ")}
                </span>
              </div>
              <div className="mt-5 flex justify-between text-sm">
                <span>Occupancy</span>
                <b>
                  {p.beds_occupied}/{p.beds_total} beds
                </b>
              </div>
              <div className="mt-2 h-1.5 overflow-hidden rounded-lg bg-lav-3">
                <div className="h-full bg-violet-brand" style={{ width: p.occupancy + "%" }} />
              </div>
              <div className="mt-4 grid grid-cols-2 gap-2 text-center text-xs">
                {[
                  ["Collected", p.collected],
                  ["Outstanding", p.due],
                ].map(([l, v], i) => (
                  <div
                    key={l}
                    className={
                      "rounded-lg p-2 " +
                      (i
                        ? "bg-rose-500/10 text-rose-700 dark:text-rose-300"
                        : "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300")
                    }
                  >
                    <p className="text-sm font-semibold">{inr(Number(v))}</p>
                    {l}
                  </div>
                ))}
              </div>
            </div>
          </Link>
        ))}
      </div>
    </section>
  );
}
export function Overview({
  p,
  pays,
  count,
  tenants,
}: {
  tenants: Stay[];
  p: OwnerPropertyDetail;
  pays: Payment[];
  count: number;
}) {
  const total = (items: Payment[]) => inr(items.reduce((v, x) => v + x.amount, 0));
  const occupied = new Set(tenants.map((t) => t.id));
  const month = new Date().toLocaleDateString("en-US", {
    month: "short",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  });
  const rents = pays.filter(
    (x) =>
      x.type === "rent" && x.status !== "waived" && occupied.has(x.stay_id || "") && x.rent_month === month,
  );
  const paid = rents.filter((x) => x.status === "paid").length;
  const maint = p.rooms.filter((r) => r.status === "maintenance").length;
  const free = p.rooms.filter(
    (r) => r.status === "active" && r.beds_occupied === 0 && r.beds_left === r.beds_total,
  ).length;
  return (
    <>
      <Metrics
        items={[
          ["Rooms", p.rooms.length],
          ["Tenants", p.tenants_count],
          ["Occupancy", p.occupancy + "%"],
          ["Collected", total(pays.filter((x) => x.status === "paid"))],
          ["Outstanding", total(pays.filter(due))],
          [
            "Free beds",
            p.rooms.reduce(
              (n, r) => n + (r.status === "active" ? (r.beds_left ?? r.beds_total - r.beds_occupied) : 0),
              0,
            ),
          ],
        ]}
      />
      <div className="mt-5 grid gap-5 md:grid-cols-2">
        <Link to="?tab=payments" className="card-soft fin-analysis p-6">
          <h2 className="font-semibold">Rent collection · this month</h2>
          <p className="mt-6 text-sm">
            {paid} of {rents.length} rent charges paid
          </p>
          <div className="my-3 h-2 rounded-lg bg-lav-3">
            <div
              className="h-full rounded-lg bg-emerald-500"
              style={{ width: (paid * 100) / (rents.length || 1) + "%" }}
            />
          </div>
          <p className="text-sm text-ink-2">{total(rents.filter(due))} outstanding</p>
        </Link>
        <Link to="?tab=rooms" className="card-soft fin-analysis p-6">
          <h2 className="font-semibold">Room status</h2>
          <div className="mt-5 grid grid-cols-3 gap-2 text-center text-xs">
            {["Occupied", "Vacant", "Maintenance"].map((v, i) => (
              <div
                key={v}
                className={"rounded-lg py-4 " + ["bg-emerald-500/10", "bg-blue-500/10", "bg-amber-500/10"][i]}
              >
                <b className="mb-1 block text-xl">{[p.rooms.length - free - maint, free, maint][i]}</b>
                {v}
              </div>
            ))}
          </div>
        </Link>
      </div>
      {!!count && (
        <Link to="?tab=requests" className="card-soft mt-4 block p-4 text-sm text-violet-brand">
          {count} booking requests awaiting review →
        </Link>
      )}
    </>
  );
}

export function Inventory({
  p,
  tenants,
  pays,
  reports,
  bookings,
}: {
  p: OwnerPropertyDetail;
  tenants: Stay[];
  pays: Payment[];
  reports: Complaint[];
  bookings: Booking[];
}) {
  const [form, set] = useState<Room | null>(null),
    [invite, select] = useState<{ r: Room; bed: number } | null>(null);
  const [filter, filterBy] = useState("");
  const path = "/owner/properties/" + p.id;
  const action = useAction(() => {
    set(null);
    select(null);
    filterBy("");
  });
  const types = [...new Set(p.rooms.map(category))];
  const blank: Room = {
    id: "",
    property_id: p.id,
    room_number: "",
    room_type: "double",
    beds_total: 2,
    beds_occupied: 0,
    floor: 1,
    rent_amount: 0,
    amenities: [],
    status: "active",
    created_at: null,
  };
  const add = (type: string) => {
    const r = p.rooms.find((x) => category(x) === type);
    set(r ? { ...r, id: "", beds_occupied: 0, room_number: "", status: "active" } : blank);
  };
  return (
    <div>
      <div className="card-soft mb-5 grid grid-cols-2 gap-5 p-5 sm:grid-cols-4">
        {[
          ["Total rooms", p.rooms.length],
          ["Occupied beds", p.beds_occupied + "/" + p.beds_total],
          ["Outstanding", inr(pays.filter(due).reduce((sum, x) => sum + x.amount, 0))],
          ["Open requests", bookings.filter((b) => b.status === "new").length],
        ].map(([label, value]) => (
          <div key={label}>
            <p className="mb-1 text-xs text-ink-2">{label}</p>
            <p className="text-lg font-semibold">{value}</p>
          </div>
        ))}
      </div>
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <select
          aria-label="Filter by room type"
          className="rn-field max-w-48 capitalize"
          value={filter}
          onChange={(e) => filterBy(e.target.value)}
        >
          <option value="">All room types</option>
          {types.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
        {filter && (
          <button
            className="text-sm text-red-600"
            onClick={() =>
              confirm(
                "Remove every empty room of this type? Occupied rooms or pending requests block removal.",
              ) &&
              action.mutate({
                run: () => apiDelete(path + "/category?name=" + encodeURIComponent(filter)),
                message: "Room type removed",
              })
            }
          >
            Remove type
          </button>
        )}
        <button className="btn-pill ml-auto" onClick={() => add(filter)}>
          <Plus size={16} />
          Add room
        </button>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {p.rooms
          .filter((r) => !filter || filter === category(r))
          .map((r) => (
            <article key={r.id} className="card-soft flex flex-col p-5">
              <div className="flex items-center justify-between">
                <h3 className="font-semibold">Room {r.room_number}</h3>
                <div className="flex gap-3 text-ink-2">
                  <button aria-label={"Edit room " + r.room_number} onClick={() => set(r)}>
                    <Pencil size={15} />
                  </button>
                  <button
                    aria-label={"Remove room " + r.room_number}
                    onClick={() =>
                      confirm("Remove room " + r.room_number + "?") &&
                      action.mutate({ run: () => apiDelete("/owner/rooms/" + r.id), message: "Room removed" })
                    }
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              </div>
              <p className="mt-1 mb-4 text-xs text-ink-2">
                <span className="capitalize">{category(r)}</span> · Floor {r.floor} ·{" "}
                {inr(r.quote?.rent_amount ?? r.rent_amount)}/mo
              </p>
              {Array.from({ length: r.beds_total }, (_, i) => {
                const bed = i + 1,
                  id = r.beds?.[bed],
                  t = tenants.find((x) => x.id === id),
                  inv = bookings.find(
                    (x) => ["invited", "holding"].includes(x.status) && x.room_id === r.id && x.bed === bed,
                  );
                const charges = t ? pays.filter((x) => x.stay_id === t.id && due(x)) : [];
                const flags = [
                  charges.some((x) => x.type === "rent") ? "Rent due" : "",
                  charges.some((x) => x.type !== "rent") ? "Bill due" : "",
                  t &&
                  reports.some(
                    (x) => x.student_id === t.student_id && ["open", "in_progress"].includes(x.status),
                  )
                    ? "Open report"
                    : "",
                ].filter(Boolean);
                const available = !id && !inv && r.status === "active";
                const content = (
                  <>
                    {t?.resident?.avatar_url ? (
                      <img
                        referrerPolicy="no-referrer"
                        className="size-6 rounded-full object-cover"
                        src={t.resident.avatar_url}
                        alt=""
                      />
                    ) : (
                      <Bed size={15} />
                    )}
                    <span className="flex-1 text-left">
                      Bed {bed} ·{" "}
                      {t?.student_name ||
                        (id
                          ? "Occupied"
                          : inv
                            ? inv.status === "holding"
                              ? "Deposit pending"
                              : "Invited"
                            : available
                              ? "Vacant"
                              : "Maintenance")}
                      {flags.length > 0 && <small className="block font-semibold">{flags.join(" · ")}</small>}
                    </span>
                    {available && <Plus size={16} />}
                  </>
                );
                const style =
                  "mb-2 flex w-full items-center gap-2 rounded-lg px-3 py-2.5 text-xs " +
                  (charges.length
                    ? "bg-rose-500/10 text-rose-700 dark:text-rose-300"
                    : flags.length || inv
                      ? "bg-amber-500/15"
                      : id
                        ? "bg-blue-500/10"
                        : available
                          ? "bg-emerald-500/10 hover:bg-emerald-500/20"
                          : "bg-lav-3");
                return t || inv ? (
                  <Link className={style} key={bed} to={t ? "?tab=tenants&stay=" + t.id : "?tab=requests"}>
                    {content}
                  </Link>
                ) : (
                  <button
                    className={style}
                    key={bed}
                    disabled={!available}
                    onClick={() => select({ r, bed })}
                  >
                    {content}
                  </button>
                );
              })}
              <p className="mt-auto pt-3 text-xs text-ink-2">{r.amenities.join(" · ")}</p>
            </article>
          ))}
      </div>
      {!p.rooms.length && <p>Add your first room to create a room type.</p>}
      <Dialog open={!!form} onOpenChange={(v) => !v && set(null)}>
        <DialogContent className="max-h-[90vh] overflow-auto">
          <DialogTitle>{form?.id ? "Edit room" : "Add room"}</DialogTitle>
          {form && (
            <form
              className="grid grid-cols-2 gap-4 text-sm"
              onSubmit={(e) => {
                e.preventDefault();
                action.mutate({
                  run: () =>
                    form.id ? apiPatch("/owner/rooms/" + form.id, form) : apiPost(path + "/rooms", form),
                  message: "Room saved",
                });
              }}
            >
              {!form.id && types.length > 0 && (
                <label className="col-span-2">
                  Use an existing type
                  <select className="rn-field" defaultValue={filter} onChange={(e) => add(e.target.value)}>
                    <option value="">New configuration</option>
                    {types.map((t) => (
                      <option key={t}>{t}</option>
                    ))}
                  </select>
                </label>
              )}
              <label>
                Room number
                <input
                  className="rn-field"
                  required
                  value={form.room_number}
                  onChange={(e) => set({ ...form, room_number: e.target.value })}
                />
              </label>
              <label>
                Sharing
                <select
                  className="rn-field"
                  value={form.room_type}
                  onChange={(e) => {
                    const k = e.target.value as Room["room_type"];
                    set({
                      ...form,
                      room_type: k,
                      label: "",
                      beds_total: { single: 1, double: 2, triple: 3, custom: 4 }[k],
                    });
                  }}
                >
                  {["single", "double", "triple", "custom"].map((t) => (
                    <option key={t}>{t}</option>
                  ))}
                </select>
              </label>
              {form.room_type === "custom" && (
                <>
                  <label>
                    Type name
                    <input
                      required
                      className="rn-field"
                      value={form.label || ""}
                      onChange={(e) => set({ ...form, label: e.target.value })}
                    />
                  </label>
                  <label>
                    Beds
                    <input
                      required
                      type="number"
                      min={1}
                      max={8}
                      className="rn-field"
                      value={form.beds_total || ""}
                      onChange={(e) => set({ ...form, beds_total: +e.target.value })}
                    />
                  </label>
                </>
              )}
              <label>
                Floor
                <input
                  required
                  type="number"
                  min={0}
                  max={30}
                  className="rn-field"
                  value={form.floor}
                  onChange={(e) => set({ ...form, floor: +e.target.value })}
                />
              </label>
              <label>
                Monthly rent per bed ₹
                <input
                  required
                  type="number"
                  min={1}
                  className="rn-field"
                  value={form.rent_amount || ""}
                  onChange={(e) => set({ ...form, rent_amount: +e.target.value })}
                />
              </label>
              <label className="col-span-2">
                Amenities, separated by commas
                <input
                  className="rn-field"
                  defaultValue={form.amenities.join(", ")}
                  key={form.room_type + form.label}
                  onChange={(e) =>
                    set({
                      ...form,
                      amenities: e.target.value
                        .split(",")
                        .map((x) => x.trim())
                        .filter(Boolean),
                    })
                  }
                />
              </label>
              <label className="col-span-2">
                <input
                  type="checkbox"
                  checked={form.status === "maintenance"}
                  onChange={(e) => set({ ...form, status: e.target.checked ? "maintenance" : "active" })}
                />{" "}
                Under maintenance
              </label>
              <button className="btn-pill col-span-2" disabled={action.isPending}>
                Save room
              </button>
            </form>
          )}
        </DialogContent>
      </Dialog>
      <Dialog open={!!invite} onOpenChange={(v) => !v && select(null)}>
        <DialogContent>
          <DialogTitle>Invite a student</DialogTitle>
          {invite && (
            <form
              className="grid gap-4 text-sm"
              onSubmit={(e) => {
                e.preventDefault();
                const body = Object.fromEntries(new FormData(e.currentTarget));
                action.mutate({
                  run: () => apiPost(path + "/invite", { ...body, room_id: invite.r.id, bed: invite.bed }),
                  message: "Invitation sent to the student dashboard",
                });
              }}
            >
              <p>
                Room {invite.r.room_number} · Bed {invite.bed} ·{" "}
                {inr(invite.r.quote?.rent_amount ?? invite.r.rent_amount)}/month · Deposit{" "}
                {inr(invite.r.quote?.deposit_amount ?? 0)}
              </p>
              <label>
                Registered student email
                <input className="rn-field" required type="email" name="email" />
              </label>
              <label>
                Move-in date
                <input className="rn-field" type="date" name="move_in" required />
              </label>
              <button className="btn-pill" disabled={action.isPending}>
                Send invitation
              </button>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
