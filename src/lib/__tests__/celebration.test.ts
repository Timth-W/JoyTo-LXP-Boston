import { describe, expect, it } from "vitest";
import { dictFor, makeFormatters } from "@/i18n";
import { outingShareMessage } from "../outing-share";
import { canShareMission, outingConfirmationAfter } from "../selectors";
import { createSeed } from "../seed";

function fixture() {
  const state = createSeed();
  state.registrations = [];
  state.missions = [];
  return state;
}

const target = { activityId: "a1", seniorId: "u-marie" };

describe("outing confirmation feedback", () => {
  it("celebrates only a newly saved registration for the submitted activity and senior", () => {
    const before = fixture();
    const after = structuredClone(before);
    after.registrations.push({ id: "new", ...target, via: "catalogue" });
    expect(outingConfirmationAfter(before, after, "register", undefined, target)).toEqual({ kind: "activity", ...target });
    expect(outingConfirmationAfter(after, after, "register", undefined, target)).toBeNull();
  });

  it("does not celebrate a rejected registration or another person's concurrent registration", () => {
    const before = fixture();
    const after = structuredClone(before);
    after.registrations.push({ id: "other", ...target, seniorId: "someone-else", via: "catalogue" });
    expect(outingConfirmationAfter(before, before, "register", undefined, target)).toBeNull();
    expect(outingConfirmationAfter(before, after, "register", undefined, target)).toBeNull();
  });

  it("does not celebrate hydration, cancellation, profile saves or missing activities", () => {
    const before = fixture();
    const after = structuredClone(before);
    after.registrations.push({ id: "new", ...target, via: "catalogue" });
    for (const action of ["load", "unregister", "update-profile"]) {
      expect(outingConfirmationAfter(before, after, action, undefined, target)).toBeNull();
    }
    after.activities = [];
    expect(outingConfirmationAfter(before, after, "register", undefined, target)).toBeNull();
  });

  it("identifies a newly published companion request without treating it as an accepted booking", () => {
    const before = fixture();
    const after = structuredClone(before);
    const mission = { ...createSeed().missions[0], id: "new-request", seniorId: target.seniorId, status: "open" as const };
    after.missions.push(mission);
    expect(outingConfirmationAfter(before, after, "create-mission", mission.id, { seniorId: mission.seniorId })).toEqual({
      kind: "request",
      missionId: mission.id,
      seniorId: mission.seniorId,
    });
    expect(outingConfirmationAfter(after, after, "create-mission", mission.id, { seniorId: mission.seniorId })).toBeNull();
    expect(outingConfirmationAfter(before, after, "create-mission", "missing", { seniorId: mission.seniorId })).toBeNull();
    expect(outingConfirmationAfter(before, after, "create-mission", mission.id, { seniorId: "someone-else" })).toBeNull();
  });

  it("includes the confirmed rendezvous in the share message and excludes private notes", () => {
    const state = createSeed();
    const activity = state.activities.find((item) => item.id === "a13")!;
    const mission = {
      ...state.missions[0],
      start: "2026-12-09T15:45",
      meetingPoint: "Library reception",
      note: "Personal booking note",
      accommodations: { notes: "Private accommodation", shareWithCompanion: false },
    };
    expect(canShareMission(state, mission)).toBe(false);
    const confirmed = { ...mission, status: "confirmed" as const };
    expect(canShareMission(state, confirmed)).toBe(true);
    const t = dictFor("en");
    const f = makeFormatters("en", t);
    const standalone = outingShareMessage({ activity }, t, f);
    expect(standalone).toContain(f.text(activity.title));
    expect(standalone).toContain(f.date(activity.start));
    expect(standalone).toContain(f.text(activity.place));
    expect(standalone).not.toContain("Meeting point");
    const accompanied = outingShareMessage({ mission: confirmed, activity }, t, f);
    expect(accompanied).toContain(`Meeting point: Library reception · ${f.date(confirmed.start)}`);
    expect(accompanied).not.toContain(mission.note);
    expect(accompanied).not.toContain(mission.accommodations.notes);
  });
});
