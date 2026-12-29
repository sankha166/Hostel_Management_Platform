import type { Booking, Room, RoomGroup } from "./types";

export function bookingStage(b: Booking) {
  if (b.status === "accepted" || (b.status === "holding" && b.deposit_paid))
    return b.survey_pending ? "survey" : "allocate";
  return b.status;
}

const labels = {
  new: "New request", invited: "Awaiting acceptance", holding: "Deposit pending",
  survey: "Survey pending", allocate: "Ready to allocate", approved: "Allocated", rejected: "Closed",
};

export const bookingLabel = (b: Booking) => b.status === "accepted"
  ? !b.submitted ? "Documents pending" : b.survey_pending ? labels.survey : "Review & allocate"
  : labels[bookingStage(b)];
export const surveyLabel = (b: Booking) =>
  b.survey_completed ? "Survey complete" : b.survey_required ? "Survey required" : "Survey optional";

export function placement(b: Booking) {
  if (b.room_number) return "Room " + b.room_number + (b.bed ? " · Bed " + b.bed : "");
  if (!b.room_group) return b.room_type_pref || "No room selected";
  const name = b.room_group.label;
  return name.charAt(0).toUpperCase() + name.slice(1) + (b.status === "rejected" ? "" : " · Bed assigned later");
}

export const groupFor = (r: Room): RoomGroup => ({
  room_type: r.room_type,
  label: r.room_type === "custom" && r.label ? r.label : r.room_type,
  beds_total: r.beds_total,
  rent_amount: r.rent_amount,
});

export const groupKey = (g: RoomGroup) => JSON.stringify([g.room_type, g.label, g.beds_total, g.rent_amount]);

// Accepted offers hold a place in the rate group, without picking a physical bed.
export function invitationInventory(rooms: Room[], bookings: Booking[]) {
  const reserved = new Set<string>();
  const held = new Map<string, number>();
  for (const b of bookings) {
    if (!["invited", "accepted", "holding"].includes(b.status)) continue;
    if (b.room_id && b.bed) reserved.add(b.room_id + ":" + b.bed);
    else if (b.room_group && b.status !== "invited") {
      const key = groupKey(b.room_group);
      held.set(key, (held.get(key) ?? 0) + 1);
    }
  }
  const groups = new Map<string, { room: Room; left: number }>();
  const available = rooms.filter(r => r.status === "active").flatMap(r => {
    const group = groupKey(groupFor(r));
    const free = Array.from({length: r.beds_total}, (_, i) => ({
      room: r, bed: i + 1, key: r.id + ":" + (i + 1), group,
    })).filter(x => !r.beds?.[x.bed] && !reserved.has(x.key));
    const item = groups.get(group) ?? { room: r, left: -(held.get(group) ?? 0) };
    item.left += free.length;
    groups.set(group, item);
    return free;
  });
  return {
    held, groups,
    beds: available.filter(x => (groups.get(x.group)?.left ?? 0) > 0),
  };
}
