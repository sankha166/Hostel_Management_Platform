import { useState } from "react";
import {
  BedDouble, Building2, CalendarDays, Check, ClipboardCheck, DoorOpen, FileText,
  Mail, Send, UserPlus, UsersRound, Wallet, type LucideIcon,
} from "lucide-react";
import { groupFor, invitationInventory } from "@/lib/invitations";
import { inr, roomTypeLabel } from "@/lib/format";
import type { Booking, Room } from "@/lib/types";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "./ui/dialog";

export type InvitationProps = {
  propertyName?: string;
  rooms: Room[];
  bookings: Booking[];
  initial?: { r: Room; bed: number };
  close: () => void;
};

type Props = InvitationProps & {
  pending: boolean;
  error?: string;
  send: (propertyId: string, body: Record<string, unknown>) => void;
};

function Options({ label, choices, second, onChange }: {
  label: string;
  choices: [string, string];
  second: boolean;
  onChange: (second: boolean) => void;
}) {
  return (
    <fieldset className="min-w-0">
      <legend className="mb-2 font-semibold">{label}</legend>
      <div className="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1">
        {choices.map((text, index) => {
          const selected = second === (index === 1);
          return (
            <button type="button" key={text} aria-pressed={selected} onClick={() => onChange(index === 1)}
              className={"flex min-h-10 items-center justify-center gap-1 rounded-lg px-1 text-[13px] font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-blue-500 " +
                (selected ? "bg-card text-[#1765c0] shadow-sm dark:bg-blue-500/20 dark:text-blue-200" : "text-ink-2 hover:text-ink")}>
              {selected && <Check size={15} aria-hidden />}
              {text}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

const roomLabel = (room: Room) => room.room_type === "custom"
  ? room.label || "Custom room" : roomTypeLabel(room.room_type);

function Step({ icon: Icon, children }: { icon: LucideIcon; children: string }) {
  return (
    <li className="flex items-start gap-2.5">
      <Icon className="mt-0.5 shrink-0 text-blue-600 dark:text-blue-300" size={16} aria-hidden />
      {children}
    </li>
  );
}

export function InvitationDialog({ propertyName, rooms, bookings, initial, close, pending, error, send }: Props) {
  const [fixed, setFixed] = useState(!!initial);
  const [required, setRequired] = useState(false);
  const [bed, chooseBed] = useState(initial ? initial.r.id + ":" + initial.bed : "");
  const [group, chooseGroup] = useState("");
  const { groups, beds } = invitationInventory(rooms, bookings);
  const offers = Array.from(groups.entries()).filter(([, item]) => item.left > 0);
  const key = group || (offers.length === 1 ? offers[0][0] : "");
  const specific = fixed ? beds.find(item => item.key === bed) : undefined;
  const offer = fixed ? undefined : offers.find(([id]) => id === key)?.[1];
  const room = specific?.room ?? offer?.room;
  const rent = room?.quote?.rent_amount ?? room?.rent_amount;
  const deposit = room?.quote?.deposit_amount ?? 0;

  return (
    <Dialog open onOpenChange={open => { if (!open && !pending) close(); }}>
      <DialogContent showCloseButton={!pending}
        className="flex max-h-[94dvh] [@media(max-height:480px)]:overflow-y-auto !max-w-[min(94vw,800px)] flex-col gap-0 overflow-hidden rounded-lg p-0 text-ink">
        <header className="flex shrink-0 items-center gap-3 border-b px-4 py-4 pr-12 sm:px-6 sm:py-5 sm:pr-12">
          <span className="grid size-11 shrink-0 place-items-center rounded-lg bg-blue-500/10 text-[#1765c0] dark:text-blue-300">
            <UserPlus size={22} aria-hidden />
          </span>
          <div className="min-w-0">
            <DialogTitle className="text-lg font-semibold">Invite a tenant</DialogTitle>
            <DialogDescription className="mt-1 flex items-center gap-1.5 text-xs text-ink-2">
              <Building2 size={14} className="shrink-0" aria-hidden />
              <span className="truncate" title={propertyName}>{propertyName || "Student accommodation"}</span>
            </DialogDescription>
          </div>
        </header>
        {!beds.length ? (
          <div className="overflow-auto p-6 text-center">
            <BedDouble className="mx-auto mb-3 text-ink-2" aria-hidden />
            <h3 className="font-semibold">No beds available</h3>
            <p className="mt-1 text-sm text-ink-2">{rooms.length ? "Check reservations in Requests or update bed availability in Rooms." : "Add a room in Rooms before inviting a tenant."}</p>
            <button type="button" className="btn-outline mt-4" onClick={close}>Close</button>
          </div>
        ) : (
          <form className="flex min-h-0 flex-col [@media(max-height:480px)]:shrink-0" onSubmit={event => {
            event.preventDefault();
            if (!room || pending) return;
            const data = new FormData(event.currentTarget);
            send(room.property_id, {
              email: String(data.get("email")).trim(), move_in: data.get("move_in"),
              survey_required: required, expected_rent: rent, expected_deposit: deposit,
              ...(specific ? {room_id: room.id, bed: specific.bed} : {room_group: groupFor(room)}),
            });
          }}>
            <div className="grid min-h-0 gap-5 overflow-y-auto overscroll-contain p-4 sm:p-6 md:grid-cols-[minmax(0,1fr)_260px] md:gap-6">
              <fieldset disabled={pending} className="min-w-0 space-y-4 sm:space-y-5">
                <div className="grid gap-2 sm:gap-3 sm:grid-cols-[minmax(0,1fr)_164px]">
                  <label className="min-w-0 font-semibold">
                    Student email
                    <span className="relative mt-2 block">
                      <Mail aria-hidden size={16} className="pointer-events-none absolute left-3 top-3.5 text-ink-2" />
                      <input className="rn-field h-11 !pl-9 font-normal" required type="email" name="email"
                        autoComplete="off" placeholder="student@example.com" aria-describedby="invite-email" />
                    </span>
                    <span id="invite-email" className="mt-1.5 block text-xs font-normal text-ink-2">Use the student’s registered email.</span>
                  </label>
                  <label className="min-w-0 font-semibold">
                    Move-in date
                    <input className="rn-field mt-2 h-11 min-w-0 font-normal dark:[color-scheme:dark]" type="date" name="move_in" required />
                  </label>
                </div>
                <div className="space-y-2 border-y py-3 sm:space-y-3 sm:py-4">
                  <Options label="Bed assignment" choices={["Assign later", "Reserve a bed"]} second={fixed} onChange={setFixed} />
                  <label className="block min-w-0 text-[13px] font-medium">
                    {fixed ? "Room and bed" : "Room type and monthly rent"}
                    <select className="rn-field mt-1.5 h-11 max-w-full truncate font-normal" required
                      value={room ? (fixed ? bed : key) : ""}
                      onChange={e => (fixed ? chooseBed : chooseGroup)(e.target.value)}>
                      <option value="">{fixed ? "Select a vacant bed" : "Select a room type"}</option>
                      {fixed ? beds.map(item => (
                        <option key={item.key} value={item.key}>
                          Room {item.room.room_number} · Bed {item.bed} · {roomLabel(item.room)}
                        </option>
                      )) : offers.map(([id, item]) => (
                        <option key={id} value={id}>
                          {roomLabel(item.room)} · {inr(item.room.quote?.rent_amount ?? item.room.rent_amount)} · {item.left} left
                        </option>
                      ))}
                    </select>
                  </label>
                  <p className="text-xs leading-relaxed text-ink-2">{fixed
                    ? "Sending this invitation reserves the selected bed."
                    : "A place is held when the student accepts, subject to availability."}</p>
                </div>
                <div>
                  <Options label="Compatibility survey" choices={["Optional", "Required"]} second={required} onChange={setRequired} />
                  <p className="mt-2 text-xs leading-relaxed text-ink-2">{required
                    ? "The student needs a completed survey to accept. Existing results count."
                    : "The student can skip the survey. Completed surveys help you compare roommates."}</p>
                </div>
              </fieldset>
              <aside className="min-w-0 space-y-4 sm:space-y-5">
                <div className="rounded-lg bg-blue-500/[0.08] p-4 dark:bg-blue-400/10" aria-live="polite">
                  <h3 className="flex items-center gap-2 font-semibold text-[#155499] dark:text-blue-200">
                    <DoorOpen size={17} aria-hidden /> Stay summary
                  </h3>
                  {room ? <>
                    <p className="mt-3 break-words text-base font-semibold">{specific
                      ? "Room " + room.room_number + " · Bed " + specific.bed : roomLabel(room)}</p>
                    <p className="mt-1 flex items-center gap-1.5 text-xs text-ink-2">
                      <UsersRound size={14} aria-hidden />{room.beds_total === 1 ? "Private room" : room.beds_total + " beds per room"}
                    </p>
                    <dl className="mt-4 space-y-2 border-t border-blue-500/15 pt-3 text-[13px]">
                      <div className="flex flex-wrap justify-between gap-1"><dt>Monthly rent</dt><dd className="font-bold tabular-nums">{inr(rent)}</dd></div>
                      <div className="flex flex-wrap justify-between gap-1"><dt>Security deposit</dt><dd className="font-semibold tabular-nums">{deposit ? inr(deposit) : "None"}</dd></div>
                    </dl>
                  </> : <p className="mt-3 text-[13px] text-ink-2">Choose {fixed ? "a bed" : "a room type"} to see rent and deposit.</p>}
                  <p className="mt-4 flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                    <Wallet size={15} aria-hidden /> No payment due now
                  </p>
                </div>
                <div className="px-1">
                  <h3 className="font-semibold">After you send</h3>
                  <ol className="mt-3 space-y-3 text-[13px] leading-5 text-ink-2">
                    <Step icon={FileText}>The student shares their profile and documents when accepting.</Step>
                    <Step icon={ClipboardCheck}>Review the submission in Requests and confirm the bed.</Step>
                    <Step icon={CalendarDays}>Rent and any deposit appear in My Stay after allocation.</Step>
                  </ol>
                </div>
              </aside>
            </div>
            <footer className="shrink-0 border-t px-4 py-3 sm:px-6 sm:py-4">
              {error && <p role="alert" className="mb-2 text-[13px] text-red-700 dark:text-red-300">{error}</p>}
              <div className="flex items-center justify-end gap-2">
                <span className="mr-auto hidden text-xs text-ink-2 sm:block">Appears in My Stay and Messages</span>
                <button type="button" className="btn-outline min-h-11 !px-4" onClick={close} disabled={pending}>Cancel</button>
                <button className="btn-pill min-h-11 max-sm:flex-1 max-sm:!px-2" disabled={!room || pending}>
                  <Send size={16} aria-hidden />{pending ? "Sending…" : "Send invitation"}
                </button>
              </div>
            </footer>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
