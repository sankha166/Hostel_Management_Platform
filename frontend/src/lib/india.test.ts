import { describe, expect, it } from "vitest";
import { INDIA, STATES, districtOptions } from "./india";

describe("India district directory", () => {
  it("includes every state and union territory in the bundled LGD snapshot", () => {
    expect(STATES).toHaveLength(36);
    expect(Object.values(INDIA).flat()).toHaveLength(790);
    for (const state of STATES) {
      expect(INDIA[state].length).toBeGreaterThan(0);
      expect(new Set(INDIA[state]).size).toBe(INDIA[state].length);
    }
  });
  it("offers all West Bengal districts, and changes options with the state", () => {
    expect(districtOptions("West Bengal")).toHaveLength(23);
    expect(districtOptions("West Bengal")).toContain("Jhargram");
    expect(districtOptions("West Bengal")).toContain("Purba Bardhaman");
    expect(districtOptions("Bihar")).toContain("Patna");
    expect(districtOptions("Bihar")).not.toContain("Kolkata");
    expect(districtOptions("")).toEqual([]);
  });
  it("preserves a saved older district label without making it a new option", () => {
    expect(districtOptions("West Bengal", "Paschim Bardhaman (Durgapur)"))
      .toContain("Paschim Bardhaman (Durgapur)");
    expect(districtOptions("West Bengal")).not.toContain("Paschim Bardhaman (Durgapur)");
    expect(districtOptions("West Bengal", "__other")).toEqual(INDIA["West Bengal"]);
  });
});
