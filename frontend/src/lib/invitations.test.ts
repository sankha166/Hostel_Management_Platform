import { describe, expect, it } from "vitest";
import type { Booking, Room } from "./types";
import { bookingStage, groupFor, groupKey, invitationInventory, placement, surveyLabel } from "./invitations";

const first: Room = {
  id: "1", property_id: "hostel", room_type: "double", room_number: "101", status: "active",
  beds_total: 2, beds_occupied: 1, beds: { 1: "resident" }, rent_amount: 5000, floor: 1,
  amenities: [], created_at: null,
};
const rooms = [first, { ...first, id: "2", room_number: "102" }];
const offer: Booking = {
  id: "offer", source: "owner", student_id: "student", student_name: "Test", student_email: "test@example.org",
  property_id: "hostel", owner_id: "owner", property_name: "Hostel", message: "", room_group: groupFor(first),
  room_id: null, room_number: "", room_type_pref: "double", move_in_date: null, created_at: null,
  status: "invited", decided_at: null, survey_required: true,
};

describe("Owner invitations", () => {
  it("distinguishes acceptance, deposit verification, the survey and final assignment", () => {
    const waiting = { ...offer, status: "accepted", survey_pending: true } as const;
    expect(bookingStage(offer)).toBe("invited");
    expect(placement(offer)).toBe("Double · Bed assigned later");
    expect(bookingStage(waiting)).toBe("survey");
    expect(bookingStage({ ...waiting, status: "holding" })).toBe("holding");
    expect(bookingStage({ ...waiting, status: "holding", deposit_paid: true })).toBe("survey");
    const done = { ...waiting, survey_completed: true, survey_pending: false };
    expect(surveyLabel(done)).toBe("Survey complete");
    expect(bookingStage(done)).toBe("allocate");
    expect(bookingStage({ ...done, status: "holding", deposit_paid: true })).toBe("allocate");
    expect(placement({ ...done, status: "approved", room_number: "102", bed: 2 })).toBe("Room 102 · Bed 2");
    expect(bookingStage({ ...offer, status: "accepted", survey_required: false })).toBe("allocate");
  });

  it("holds a place only after acceptance without hiding either physical bed", () => {
    const key = groupKey(groupFor(first));
    expect(invitationInventory(rooms, [offer]).groups.get(key)?.left).toBe(2);
    const held = { ...offer, status: "holding" } as const;
    const inventory = invitationInventory(rooms, [held]);
    expect(inventory.groups.get(key)?.left).toBe(1);
    expect(inventory.beds.map(x => x.key)).toEqual(["1:2", "2:2"]);
    const full = invitationInventory(rooms, [held, { ...offer, id: "other", status: "accepted" }]);
    expect(full.beds).toEqual([]);
  });

  it("excludes maintenance, reserved beds and occupied beds while separating different rates", () => {
    const fixed = { ...offer, room_group: null, room_id: "2", bed: 2 };
    const third = { ...first, id: "3", rent_amount: 6000 };
    const inventory = invitationInventory([...rooms, third, { ...third, id: "4", status: "maintenance" }], [
      fixed, { ...offer, status: "accepted" },
    ]);
    expect(inventory.beds.map(x => x.key)).toEqual(["3:2"]);
    expect(invitationInventory(rooms, [{ ...fixed, status: "rejected" }]).beds).toHaveLength(2);
  });
});
