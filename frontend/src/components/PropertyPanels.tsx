import { bookingLabel, bookingStage, groupFor, groupKey, invitationInventory } from "@/lib/invitations";
import { ProfilePhoto } from "@/components/ProfilePhoto";
import { useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { useMutation } from "@tanstack/react-query";
import {
  Bed,
  Building2,
  Users,
  IndianRupee,
  TrendingUp,
  Clock,
  Plus,
  Pencil,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { apiPost, apiPatch, apiDelete, errMsg } from "@/lib/api";
import { queryClient } from "@/lib/queryClient";
import type {
  OwnerPropertyDetail,
  Room,
  Stay,
  Complaint,
  Payment,
  Booking,
} from "@/lib/types";
import { inr, FALLBACK_IMG } from "@/lib/format";
import { Dialog, DialogContent, DialogTitle } from "./ui/dialog";

export const due = (p: Payment) => p.status === "pending" || p.status === "overdue";
export const category = (r: Room) => (r.room_type === "custom" && r.label ? r.label : r.room_type);
export function useAction(done?: () => void) {
  return useMutation({
    mutationFn: ({ run }: { run: () => Promise<unknown>; message: string }) => run(),
    onSuccess: (_, v) => {
      toast.success(v.message);
      done?.();
      // Refresh related operational records without reloading authentication or identity documents.
      void queryClient.invalidateQueries({
        predicate: ({queryKey}) => !["me", "owner-kyc", "admission", "bank-directory", "cities", "choices",
          "wishlist-ids", "food-cats", "food-menu", "food-cooks"].includes(String(queryKey[0])),
      });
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
          <div
            key={label}
            className="card-soft rn-stat fin-kpi min-w-0 p-4"
            style={{ "--accent": tones[i] } as React.CSSProperties}
          >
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
  const used = p.rooms.filter(r => r.status === "active" && r.beds_occupied > 0).length;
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
          <div className="mt-5 grid grid-cols-2 gap-2 text-center text-xs sm:grid-cols-4">
            {["Occupied", "Reserved", "Vacant", "Maintenance"].map((v, i) => (
              <div
                key={v}
                className={"rounded-lg py-4 " + ["bg-emerald-500/10", "bg-violet-500/10", "bg-blue-500/10", "bg-amber-500/10"][i]}
              >
                <b className="mb-1 block text-xl">{[used, p.rooms.length - free - maint - used, free, maint][i]}</b>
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
  const { groups, held } = invitationInventory(p.rooms, bookings);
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
          [
            "Open requests",
            bookings.filter((b) => b.status === "new" || bookingStage(b) === "allocate").length,
          ],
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
      {!!held.size && (
        <Link to="?tab=requests" className="mb-4 block rounded-lg bg-blue-500/10 p-3 text-sm text-ink">
          <strong>Awaiting bed assignment</strong>
          {Array.from(held, ([key, count]) => {
            const r = groups.get(key)?.room;
            return r && <span key={key} className="ml-3 capitalize">{category(r)} · {inr(r.rent_amount)} × {count}</span>;
          })}
          <span className="mt-1 block text-xs text-ink-2">These places are reserved across rooms of the same type and rate. Review requests →</span>
        </Link>
      )}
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
                    (x) => ["invited", "accepted", "holding"].includes(x.status) && x.room_id === r.id && x.bed === bed,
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
                const available = !id && !inv && r.status === "active" && (groups.get(groupKey(groupFor(r)))?.left ?? 0) > 0;
                const content = (
                  <>
                    {t ? (
                      <ProfilePhoto src={t.resident?.avatar_url} className="size-6" />
                    ) : (
                      <Bed size={15} />
                    )}
                    <span className="flex-1 text-left">
                      Bed {bed} ·{" "}
                      {t?.student_name ||
                        (id
                          ? "Occupied"
                          : inv
                            ? bookingLabel(inv)
                            : available
                              ? "Vacant"
                              : r.status === "active" ? "Reserved by type" : "Maintenance")}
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
      {invite && (
        <InvitationForm rooms={p.rooms} bookings={bookings} initial={invite} close={() => select(null)} />
      )}
    </div>
  );
}

type InvitationProps = { rooms: Room[]; bookings: Booking[] };
export function InviteTenant({ rooms, bookings }: InvitationProps) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className="btn-pill !px-3 !py-2 text-sm" onClick={() => setOpen(true)}>
        <Plus size={16} />
        Invite tenant
      </button>
      {open && <InvitationForm rooms={rooms} bookings={bookings} close={() => setOpen(false)} />}
    </>
  );
}

function InvitationForm({
  rooms,
  bookings,
  initial,
  close,
}: InvitationProps & { initial?: { r: Room; bed: number }; close: () => void }) {
  const [fixed, setFixed] = useState(!!initial);
  const [required, setRequired] = useState(false);
  const [selected, choose] = useState(initial ? initial.r.id + ":" + initial.bed : "");
  const action = useAction(close);
  const { groups, beds } = invitationInventory(rooms, bookings);
  const offers = Array.from(groups.entries()).filter(([, item]) => item.left > 0);
  const value = selected || (!fixed && offers.length === 1 ? offers[0][0] : "");
  const specific = fixed ? beds.find(item => item.key === value) : undefined;
  const room = fixed ? specific?.room : offers.find(([key]) => key === value)?.[1].room;
  const rent = room?.quote?.rent_amount ?? room?.rent_amount;
  const deposit = room?.quote?.deposit_amount ?? 0;
  const toggle = (label: string, options: string[], active: boolean, change: (v: boolean) => void) => (
    <fieldset>
      <legend className="mb-1.5 font-medium">{label}</legend>
      <div className="grid grid-cols-2 gap-1 rounded-lg bg-lav-3 p-1">
        {options.map((text, i) => (
          <button type="button" key={text} aria-pressed={active === !!i} onClick={() => change(!!i)}
            className={"rounded-lg px-2 py-2 font-medium transition-colors " +
              (active === !!i ? "bg-blue-700 text-white shadow-sm" : "text-ink-2 hover:text-ink")}>
            {text}
          </button>
        ))}
      </div>
    </fieldset>
  );
  return (
    <Dialog open onOpenChange={(v) => !v && close()}>
      <DialogContent className="!max-w-[min(94vw,520px)] max-h-[92dvh] overflow-y-auto rounded-lg">
        <DialogTitle>Invite a student</DialogTitle>
        {!beds.length ? (
          <p>All places are occupied or reserved. Check Requests for students awaiting assignment.</p>
        ) : (
          <form className="grid gap-4 text-sm" onSubmit={(e) => {
            e.preventDefault();
            if (!room || action.isPending) return;
            const form = Object.fromEntries(new FormData(e.currentTarget));
            action.mutate({
              run: () => apiPost("/owner/properties/" + room.property_id + "/invite", {
                ...form, survey_required: required, expected_rent: rent, expected_deposit: deposit,
                ...(specific ? {room_id: room.id, bed: specific.bed} : {room_group: groupFor(room)}),
              }),
              message: "Invitation sent to My Stay and Messages",
            });
          }}>
            <div className="grid gap-3 sm:grid-cols-[1.5fr_1fr]">
              <label>Registered student email
                <input className="rn-field mt-1" required type="email" name="email" />
              </label>
              <label>Move-in date
                <input className="rn-field mt-1" type="date" name="move_in" required />
              </label>
            </div>
            {toggle("Bed assignment", ["Assign later", "Reserve a bed"], fixed, next => {
              if (next !== fixed) { setFixed(next); choose(""); }
            })}
            <label>
              {fixed ? "Available room and bed" : "Room type and rate"}
              <select className="rn-field mt-1 max-w-full" value={room ? value : ""} required
                onChange={e => choose(e.target.value)}>
                <option value="">{fixed ? "Select a vacant bed" : "Select a room type"}</option>
                {fixed ? beds.map(item => (
                  <option key={item.key} value={item.key}>
                    Room {item.room.room_number} · Bed {item.bed} · {category(item.room)}
                  </option>
                )) : offers.map(([key, item]) => (
                  <option key={key} value={key}>
                    {category(item.room)} · {item.room.beds_total} per room · {inr(item.room.quote?.rent_amount ?? item.room.rent_amount)}/mo · {item.left} left
                  </option>
                ))}
              </select>
            </label>
            <div className="rounded-lg bg-blue-500/10 p-3">
              {room && <p className="mb-1 font-semibold">{inr(rent)}/month · {deposit ? inr(deposit) + " deposit" : "No deposit"}</p>}
              <p className="text-xs leading-relaxed text-ink-2">
                {fixed ? "This bed is reserved when you send the invitation." : "A place is reserved when the student accepts, subject to availability."}
                {" "}Confirm the final bed in Requests after acceptance{deposit ? ", payment and document review" : ""}.
              </p>
            </div>
            <div>
              {toggle("Compatibility survey", ["Optional", "Required"], required, setRequired)}
              <p className="mt-2 text-xs leading-relaxed text-ink-2">
                {required ? "The student must complete the survey before allocation. An existing survey counts." : "You can assign a bed even if the student skips the survey."}
                {" "}You’ll see match percentages for current residents. Answers stay private.
              </p>
            </div>
            <button className="btn-pill" disabled={!room || action.isPending}>
              {action.isPending ? "Sending…" : "Send invitation"}
            </button>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
