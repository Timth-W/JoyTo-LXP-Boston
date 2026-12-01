import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GET, POST } from "../../app/api/backend/route";
import { signUp } from "../actions";
import { applyBackendAction, isBackendMutationAction } from "../backend-actions";
import { appStateStore, createBackendStore, parseStatePayload } from "../backend";
import { backendView, createSession, sessionActor, SESSION_COOKIE } from "../backend-session";
import { toLocalIso } from "../format";
import { createSeed } from "../seed";
import { missionById, missionForCompanion, registrationsFor, seatsLeft, userById } from "../selectors";
import type { State } from "../types";

const files: string[] = [];

afterEach(() => {
  for (const file of files.splice(0)) {
    try {
      rmSync(file, { force: true });
    } catch {
      // ignore cleanup errors for test temp files
    }
  }
});

describe("server-side state store", () => {
  it("dispatches account and activity mutations through persisted backend transactions", async () => {
    const dir = mkdtempSync(join(tmpdir(), "joyto-backend-flow-"));
    const file = join(dir, "state.json");
    files.push(file);

    const store = createBackendStore(file);
    const signup = await store.transact((draft) =>
      applyBackendAction(draft, "signup", {
        role: "senior",
        email: "server-flow@test.local",
        passwordHash: "test-hash",
        firstName: "Server",
        lastName: "Flow",
        sector: "centre",
        interests: [],
      }),
    );
    expect(signup.result).toMatchObject({ ok: true });
    if (!signup.result || typeof signup.result !== "object" || !("userId" in signup.result)) throw new Error("Signup failed");
    const userId = String(signup.result.userId);

    await store.transact((draft) =>
      applyBackendAction(draft, "register", { activityId: "a4", seniorId: userId, via: "catalogue" }, userId),
    );
    const persisted = await store.load();

    expect(persisted.users.some((user) => user.id === userId)).toBe(true);
    expect(persisted.registrations.some((registration) => registration.activityId === "a4" && registration.seniorId === userId)).toBe(true);
    expect(isBackendMutationAction("write-state")).toBe(false);
  });

  it("reads JSON payloads returned as either strings or objects", () => {
    const seed = createSeed();

    expect(parseStatePayload(seed)).toEqual(seed);
    expect(parseStatePayload(JSON.stringify(seed))).toEqual(seed);
    expect(parseStatePayload({ ...seed, version: 3 })).toEqual(seed);
    expect(parseStatePayload({ ...seed, version: 7 })).toEqual(seed);
    expect(parseStatePayload({ ...seed, version: 8 })).toEqual(seed);
    expect(parseStatePayload({ ...seed, version: 9 })).toEqual(seed);
    expect(parseStatePayload({ ...seed, version: 10 })).toEqual(seed);
    expect(parseStatePayload({ ...seed, version: 11 })).toEqual(seed);
    expect(parseStatePayload({ ...seed, version: 12 })).toEqual(seed);
    expect(() => parseStatePayload({ version: -1 })).toThrow(/unsupported version or shape/i);
  });

  it("rejects new gift card purchases from older clients", async () => {
    const state = createSeed();
    const family = createSession(state, "u-sophie", undefined);
    const transact = vi.spyOn(appStateStore, "transact").mockImplementation(async (mutator) => ({ result: mutator(state), state }));
    try {
      const response = await POST(
        new NextRequest("http://localhost/api/backend", {
          method: "POST",
          headers: { cookie: `${SESSION_COOKIE}=${family}` },
          body: JSON.stringify({ action: "buy-gift-card", payload: { buyerId: "u-sophie", seniorId: "u-marie" } }),
        }),
      );
      expect(response.status).toBe(400);
      expect(transact).not.toHaveBeenCalled();
    } finally {
      transact.mockRestore();
    }
  });

  it("accepts only one of two concurrent registrations for the eighth place in an accompanied group", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "joyto-group-capacity-")), "state.json");
    files.push(file);
    const store = createBackendStore(file);
    const activityId = "a22";
    await store.transact((state) => {
      for (let index = 0; index < 7; index++) {
        const seniorId = `group-senior-${index}`;
        state.users.push({ ...userById(state, "u-marie")!, id: seniorId });
        state.registrations.push({ id: `group-registration-${index}`, activityId, seniorId, via: "catalogue" });
      }
    });

    const familyEntry = { activityId, seniorId: "u-marie", via: "catalogue" };
    const joyEntry = { activityId, seniorId: "u-jeanne", via: "assistant" };
    const registerFor = (payload: typeof familyEntry, actorId: string) =>
      store.transact((state) => applyBackendAction(state, "register", payload, actorId));
    const [family, joy] = await Promise.allSettled([registerFor(familyEntry, "u-sophie"), registerFor(joyEntry, "u-jeanne")]);
    expect(family.status).toBe("fulfilled");
    expect(joy).toMatchObject({
      status: "rejected",
      reason: expect.objectContaining({ message: "This activity is unavailable for registration." }),
    });

    await registerFor(familyEntry, "u-sophie");
    const full = await store.load();
    expect(registrationsFor(full, activityId)).toHaveLength(8);
    expect(seatsLeft(full, full.activities.find((activity) => activity.id === activityId)!)).toBe(0);
    await store.transact((state) => applyBackendAction(state, "unregister", familyEntry, "u-sophie"));
    await registerFor(joyEntry, "u-jeanne");
    expect(registrationsFor(await store.load(), activityId)).toHaveLength(8);
  });

  it("keeps smaller capacities and regular activities at their configured limits", () => {
    const state = createSeed();
    const group = state.activities.find(({ id }) => id === "a22")!;
    const regular = state.activities.find(({ id }) => id === "a16")!;
    expect(seatsLeft(state, group)).toBe(8);
    group.capacity = 5;
    expect(seatsLeft(state, group)).toBe(5);
    expect(seatsLeft(state, regular)).toBe(regular.capacity);
  });

  it("marks the accompanied demo groups when upgrading without changing existing registrations or check-ins", () => {
    const seed = createSeed();
    const legacy = {
      ...seed,
      version: 18,
      activities: seed.activities.map(({ accompaniedGroup: _accompaniedGroup, ...activity }) => activity),
      moodCheckIns: [{ id: "a".repeat(32), seniorId: "u-marie", mood: "okay" as const, createdAt: seed.now }],
    };
    expect(parseStatePayload(legacy)).toEqual({ ...legacy, version: seed.version, activities: seed.activities });
  });

  it("shares senior health notes only on assigned missions with consent from the senior or linked family", async () => {
    const state = createSeed();
    const senior = createSession(state, "u-marie", undefined);
    const family = createSession(state, "u-sophie", undefined);
    const companion = createSession(state, "u-lea", undefined);
    const otherCompanion = createSession(state, "u-karim", undefined);
    const delegated = createSession(state, "u-sophie", undefined);
    const link = state.links.find((item) => item.seniorId === "u-marie" && item.familyId === "u-sophie")!;
    link.seniorAccessGranted = true;
    state.sessions!.at(-1)!.actingSeniorId = "u-marie";
    const transact = vi.spyOn(appStateStore, "transact").mockImplementation(async (mutator) => ({ result: mutator(state), state }));
    const post = (token: string, payload: Record<string, unknown>) =>
      POST(
        new NextRequest("http://localhost/api/backend", {
          method: "POST",
          headers: { cookie: `${SESSION_COOKIE}=${token}` },
          body: JSON.stringify({ action: "update-senior-health", payload }),
        }),
      );
    const healthFromView = (token: string | undefined) => userById(backendView(state, token), "u-marie");
    const mission = missionById(state, "m3")!;
    const offer = state.offers.find(({ missionId }) => missionId === mission.id)!;
    const sharing = { seniorId: mission.seniorId, shareWithCompanion: true };
    const companionView = () => backendView(state, companion);

    try {
      expect((await post(senior, { restrictions: "  Step-free access  " })).ok).toBe(true);
      expect(healthFromView(senior)?.healthRestrictions).toBe("Step-free access");
      expect(healthFromView(family)).toBeDefined();
      expect(healthFromView(family)).not.toHaveProperty("healthRestrictions");
      expect(healthFromView(delegated)).not.toHaveProperty("healthRestrictions");
      expect(healthFromView(family)?.shareHealthWithCompanion).toBe(false);
      expect(JSON.stringify(companionView())).not.toContain("Step-free access");
      expect(JSON.stringify(backendView(state, undefined))).not.toContain("Step-free access");
      expect((await post(family, { ...sharing, restrictions: "Changed" })).ok).toBe(false);
      expect((await post(delegated, { restrictions: "Changed" })).ok).toBe(false);
      expect((await post(senior, { restrictions: "x".repeat(501) })).ok).toBe(false);
      expect((await post(family, { ...sharing, seniorId: "u-jeanne" })).ok).toBe(false);
      expect((await post(companion, sharing)).ok).toBe(false);
      expect(healthFromView(senior)?.healthRestrictions).toBe("Step-free access");

      mission.status = "open";
      offer.status = "pending";
      expect((await post(family, sharing)).ok).toBe(true);
      expect(healthFromView(senior)?.shareHealthWithCompanion).toBe(true);
      expect(healthFromView(family)).not.toHaveProperty("healthRestrictions");
      expect(JSON.stringify(companionView())).not.toContain("Step-free access");

      applyBackendAction(state, "accept-offer", { offerId: offer.id }, "u-sophie");
      const assigned = companionView();
      expect(healthFromView(companion)).not.toHaveProperty("healthRestrictions");
      expect(missionForCompanion(assigned, missionById(assigned, mission.id)!, "u-lea").seniorHealthRestrictions).toBe("Step-free access");
      expect(JSON.stringify(backendView(state, otherCompanion))).not.toContain("Step-free access");

      expect((await post(senior, { ...sharing, shareWithCompanion: false })).ok).toBe(true);
      expect(JSON.stringify(companionView())).not.toContain("Step-free access");
      expect((await post(senior, sharing)).ok).toBe(true);
      expect((await post(senior, { restrictions: " " })).ok).toBe(true);
      expect(healthFromView(senior)).not.toHaveProperty("healthRestrictions");
      expect(JSON.stringify(companionView())).not.toContain("Step-free access");
    } finally {
      transact.mockRestore();
    }
  });

  it("redeems account access codes when linking or signing up, and consumes them once", () => {
    const state = createSeed();
    const familyId = "u-sophie";
    const seniorId = "u-jeanne";
    const generate = () => applyBackendAction(state, "create-senior-access-invite", {}, seniorId) as string;
    const link = (code: string) => applyBackendAction(state, "link-by-code", { familyId, code, relation: "daughter" }, familyId);
    const accessGranted = (id: string) =>
      state.links.find((item) => item.seniorId === seniorId && item.familyId === id)?.seniorAccessGranted;
    expect(link("JOY-3307")).toEqual({ seniorId });
    expect(accessGranted(familyId)).toBeUndefined();

    const initial = generate();
    const active = generate();
    const storedInvite = userById(state, seniorId)!.seniorAccessInvite!;
    expect(storedInvite.codeHash).not.toBe(active);
    expect(backendView(state, createSession(state, seniorId, undefined)).users.find((user) => user.id === seniorId)).not.toHaveProperty(
      "seniorAccessInvite",
    );
    expect(link(initial)).toBe("code");
    expect(link(active.toLowerCase())).toEqual({ seniorId });
    expect(accessGranted(familyId)).toBe(true);
    expect(link(active)).toBe("code");

    const expired = generate();
    userById(state, seniorId)!.seniorAccessInvite!.expiresAt = Date.now() - 1;
    expect(link(expired)).toBe("code");
    const newCode = generate();
    const signup = applyBackendAction(state, "signup", {
      role: "family",
      email: "new-family@example.test",
      firstName: "New",
      lastName: "Family",
      passwordHash: "test",
      sector: "centre",
      interests: [],
      inviteCode: newCode,
      relation: "son",
    }) as { ok: boolean; userId: string };
    expect(signup.ok).toBe(true);
    expect(accessGranted(signup.userId)).toBe(true);
    expect(link(newCode)).toBe("code");
  });

  it("switches to an authorized senior and returns to the original family session", async () => {
    const state = createSeed();
    const family = createSession(state, "u-sophie", undefined);
    const senior = createSession(state, "u-marie", undefined);
    const link = state.links.find((candidate) => candidate.familyId === "u-sophie" && candidate.seniorId === "u-marie")!;
    const load = vi.spyOn(appStateStore, "load").mockResolvedValue(state);
    const transact = vi.spyOn(appStateStore, "transact").mockImplementation(async (mutator) => ({ result: mutator(state), state }));
    const url = "http://localhost/api/backend";
    const post = (token: string, action: string, payload: object, actorId?: string) =>
      POST(
        new NextRequest(url, {
          method: "POST",
          headers: { cookie: `${SESSION_COOKIE}=${token}` },
          body: JSON.stringify({ action, payload, actorId }),
        }),
      );
    const view = async (token: string) =>
      (await (await GET(new NextRequest(url, { headers: { cookie: `${SESSION_COOKIE}=${token}` } }))).json()).state as State;
    const cookie = (response: Response) => response.headers.get("set-cookie")!.match(/joyto_session=([a-f0-9]{64})/)![1];

    try {
      const needsAccess = await post(family, "enter-senior-account", { seniorId: "u-marie" });
      expect(await needsAccess.json()).toMatchObject({ result: "accessRequired", state: { currentUserId: "u-sophie" } });
      expect(needsAccess.headers.get("set-cookie")).toBeNull();
      const sharedCode = await post(family, "enter-senior-account", { seniorId: "u-marie", accessCode: "JOY-4821" });
      expect(await sharedCode.json()).toMatchObject({ result: "invalidCode" });
      expect((await post(family, "set-family-senior-access", { linkId: link.id, granted: true })).ok).toBe(false);
      expect((await post(senior, "set-family-senior-access", { linkId: link.id, granted: true })).ok).toBe(true);
      expect((await post(family, "enter-senior-account", { seniorId: "u-jeanne" })).ok).toBe(false);

      const delegated = cookie(await post(family, "enter-senior-account", { seniorId: "u-marie" }));
      expect(await view(delegated)).toMatchObject({ currentUserId: "u-marie", delegatedSenior: true });
      expect((await view(family)).currentUserId).toBeNull();
      expect(await view(senior)).not.toHaveProperty("delegatedSenior");
      expect((await post(delegated, "regenerate-invite-code", { seniorId: "u-marie" })).ok).toBe(false);
      expect((await post(delegated, "create-senior-access-invite", {})).ok).toBe(false);
      expect((await post(delegated, "unlink-family", { linkId: link.id, byUserId: "u-marie" })).ok).toBe(false);
      expect((await post(delegated, "set-family-senior-access", { linkId: link.id, granted: false })).ok).toBe(false);

      const returned = cookie(await post(delegated, "leave-senior-account", {}));
      expect((await view(returned)).currentUserId).toBe("u-sophie");
      expect((await view(delegated)).currentUserId).toBeNull();
      const second = cookie(await post(returned, "enter-senior-account", { seniorId: "u-marie" }));
      expect((await post(senior, "set-family-senior-access", { linkId: link.id, granted: false })).ok).toBe(true);
      expect(await view(second)).toMatchObject({ currentUserId: "u-sophie" });
      expect((await post(second, "mark-all-read", { userId: "u-sophie" }, "u-marie")).ok).toBe(false);
      expect(await (await post(second, "enter-senior-account", { seniorId: "u-marie" })).json()).toMatchObject({
        result: "accessRequired",
      });

      const otherSenior = createSession(state, "u-jeanne", undefined);
      const { result: wrongCode } = await (await post(otherSenior, "create-senior-access-invite", {})).json();
      const wrongAccount = await post(second, "enter-senior-account", { seniorId: "u-marie", accessCode: wrongCode });
      expect(await wrongAccount.json()).toMatchObject({ result: "invalidCode" });
      expect(userById(state, "u-jeanne")?.seniorAccessInvite).toBeDefined();

      const { result: accessCode } = await (await post(senior, "create-senior-access-invite", {})).json();
      const usedCode = await post(second, "enter-senior-account", { seniorId: "u-marie", accessCode });
      const enteredWithCode = cookie(usedCode);
      expect(await usedCode.json()).toMatchObject({ result: "entered", state: { currentUserId: "u-marie", delegatedSenior: true } });
      expect(userById(state, "u-marie")?.seniorAccessInvite).toBeUndefined();
      const familyAfterCode = cookie(await post(enteredWithCode, "leave-senior-account", {}));

      const created = await post(familyAfterCode, "add-managed-senior", {
        firstName: "Claire",
        lastName: "Martin",
        sector: "gardens",
        relation: "son",
      });
      const { seniorId } = (await created.json()).result;
      const managed = cookie(await post(familyAfterCode, "enter-senior-account", { seniorId }));
      expect(await view(managed)).toMatchObject({ currentUserId: seniorId, delegatedSenior: true });
      expect((await post(managed, "update-profile", { userId: seniorId, patch: { bio: "Music" } })).ok).toBe(true);
      expect((await post(managed, "update-senior-health", { restrictions: "Seating breaks" })).ok).toBe(true);
      expect(userById(await view(managed), seniorId)?.healthRestrictions).toBe("Seating breaks");
    } finally {
      load.mockRestore();
      transact.mockRestore();
    }
  });

  it("lets a family manage an outing and registrations for a senior without an account", () => {
    const state = createSeed();
    const familyId = "u-sophie";
    const input = { firstName: " Claire ", lastName: "Martin", sector: "gardens", relation: "son" };
    expect(() => applyBackendAction(state, "add-managed-senior", input, "u-marie")).toThrow();
    expect(() => applyBackendAction(state, "add-managed-senior", { ...input, sector: "invalid" }, familyId)).toThrow();
    const { seniorId } = applyBackendAction(state, "add-managed-senior", input, familyId) as { seniorId: string };
    const token = createSession(state, familyId, undefined);
    const profile = userById(state, seniorId);
    expect(profile).toMatchObject({ role: "senior", managed: true, firstName: "Claire" });
    expect(profile).not.toHaveProperty("email");
    expect(profile).not.toHaveProperty("passwordHash");
    expect(profile).not.toHaveProperty("inviteCode");
    expect(sessionActor(state, createSession(state, seniorId, undefined))).toBeUndefined();
    expect(applyBackendAction(state, "login", { email: "", passwordHash: "" })).toEqual({ ok: false, error: "credentials" });
    expect(backendView(state, token).currentUserId).toBe(familyId);

    const patch = { userId: seniorId, patch: { bio: "Walks and music", interests: ["walk", "music"] } };
    const enrollment = { seniorId, activityId: "a13", via: "catalogue" };
    const request = {
      seniorId,
      bookedById: familyId,
      payerId: familyId,
      activityId: null,
      type: "walk",
      note: "",
      start: "2026-12-09T15:00",
      durationMin: 90,
      sector: "gardens",
      meetingPoint: "Test meeting point",
      accommodations: { notes: "  Step-free meeting point  ", shareWithCompanion: true },
      via: "manual",
      autoAcceptVerifiedCompanion: false,
    };
    const unrelated = applyBackendAction(state, "signup", {
      role: "family",
      email: "unrelated@example.test",
      passwordHash: "test",
      firstName: "Other",
      lastName: "Family",
      sector: "centre",
      interests: [],
    }) as { userId: string };
    expect(() => applyBackendAction(state, "update-profile", patch, unrelated.userId)).toThrow();
    expect(() => applyBackendAction(state, "register", enrollment, unrelated.userId)).toThrow();
    expect(() => applyBackendAction(state, "create-mission", { ...request, bookedById: unrelated.userId }, unrelated.userId)).toThrow();
    expect(() => applyBackendAction(state, "create-mission", { ...request, payerId: seniorId }, familyId)).toThrow();

    applyBackendAction(state, "update-profile", patch, familyId);
    applyBackendAction(state, "register", enrollment, familyId);
    expect(backendView(state, token).users.find((user) => user.id === seniorId)).toMatchObject({ managed: true, ...patch.patch });
    expect(backendView(state, token).registrations).toContainEqual(expect.objectContaining(enrollment));
    applyBackendAction(state, "unregister", enrollment, familyId);
    expect(backendView(state, token).registrations).not.toContainEqual(expect.objectContaining(enrollment));

    const missionId = applyBackendAction(state, "create-mission", request, familyId) as string;
    const mission = missionById(state, missionId)!;
    const companion = userById(state, "u-lea")!;
    const companionToken = createSession(state, companion.id, undefined);
    const companionView = () => missionById(backendView(state, companionToken), missionId);
    expect(companionView()).toBeDefined();
    expect(companionView()).not.toHaveProperty("accommodations");
    expect(missionForCompanion(state, mission, companion.id)).toMatchObject({ seniorLastName: null, meetingPoint: null });
    applyBackendAction(state, "offer-help", { missionId, companionId: companion.id }, companion.id);
    const offer = state.offers.find((item) => item.missionId === missionId)!;
    applyBackendAction(state, "accept-offer", { offerId: offer.id }, familyId);
    expect(missionForCompanion(state, mission, companion.id)).toMatchObject({
      seniorLastName: "Martin",
      meetingPoint: request.meetingPoint,
    });
    expect(companionView()?.accommodations).toEqual({ notes: "Step-free meeting point", shareWithCompanion: true });
    mission.accommodations!.shareWithCompanion = false;
    expect(companionView()).not.toHaveProperty("accommodations");
    expect(missionById(backendView(state, token), missionId)?.accommodations?.notes).toBe("Step-free meeting point");
    applyBackendAction(state, "complete-mission", { missionId }, familyId);
    expect(() => applyBackendAction(state, "rate-mission", { missionId, rating: 5 }, unrelated.userId)).toThrow();
    applyBackendAction(state, "rate-mission", { missionId, rating: 5, review: "Great outing" }, familyId);
    expect(backendView(state, token).missions).toContainEqual(expect.objectContaining({ id: missionId, status: "done", rating: 5 }));
    expect(backendView(state, token).payments).toContainEqual(
      expect.objectContaining({ missionId, payerId: familyId, status: "captured" }),
    );
  });

  it("adds the new Joy catalogue entries to version 16 without changing existing bookings or activities", () => {
    const seed = createSeed();
    const newIds = ["a24", "a25", "a26"];
    const legacy = { ...seed, version: 16, activities: seed.activities.filter(({ id }) => !newIds.includes(id)) };
    legacy.activities[0] = { ...legacy.activities[0], capacity: 23 };
    const migrated = parseStatePayload(legacy);
    expect(migrated).toEqual({
      ...legacy,
      version: seed.version,
      activities: [...legacy.activities, ...seed.activities.filter(({ id }) => newIds.includes(id))],
    });
  });

  it("starts an empty mood history when loading a version 17 database", () => {
    const current = createSeed();
    const { moodCheckIns: _moodCheckIns, ...legacy } = current;
    expect(parseStatePayload({ ...legacy, version: 17 })).toEqual(current);
  });

  it("alerts only linked family after two distinct low moods in a calendar week", () => {
    const state = createSeed();
    const seniorId = "u-marie";
    const familyId = "u-sophie";
    const family = createSession(state, familyId, undefined);
    const senior = createSession(state, seniorId, undefined);
    const companion = createSession(state, "u-lea", undefined);
    const secondRelative = { ...userById(state, familyId)!, id: "other-relative" };
    state.users.push(secondRelative, { ...secondRelative, id: "unlinked-family" });
    state.links.push({ ...state.links[0], id: "second-link", familyId: secondRelative.id });
    const unlinked = createSession(state, "unlinked-family", undefined);
    const id = (number: number) => number.toString(16).padStart(32, "0");
    const record = (number: number, mood: "good" | "okay" | "low") =>
      applyBackendAction(state, "record-joy-mood", { checkInId: id(number), mood }, seniorId);
    const notices = (value: State) => value.notifications.filter((notice) => notice.type === "lowMoodCheckIns");

    state.now = "2026-12-05T10:00";
    record(1, "low");
    record(1, "low");
    expect(state.moodCheckIns).toHaveLength(1);
    record(1, "okay");
    record(2, "low");
    record(3, "good");
    expect(notices(state)).toHaveLength(0);

    state.now = "2026-12-06T10:00";
    record(3, "low");
    record(4, "low");
    expect(notices(state).map(({ userId }) => userId)).toEqual([familyId, secondRelative.id]);
    expect(backendView(state, family).moodCheckIns).toEqual([]);
    expect(backendView(state, senior).moodCheckIns).toEqual([]);
    expect(notices(backendView(state, family))).toMatchObject([{ params: { seniorId }, href: `/family/relatives/${seniorId}` }]);
    expect(notices(backendView(state, companion))).toEqual([]);
    expect(notices(backendView(state, unlinked))).toEqual([]);

    state.now = "2026-12-07T10:00";
    record(5, "low");
    expect(notices(state)).toHaveLength(2);
    record(6, "low");
    expect(notices(state)).toHaveLength(4);
    state.links = state.links.filter((link) => link.familyId !== familyId);
    expect(notices(backendView(state, family))).toEqual([]);
  });

  it("validates check-ins and rejects recording by family, companions, or delegated sessions", () => {
    const state = createSeed();
    const payload = { checkInId: "a".repeat(32), mood: "low" };
    const record = (actorId?: string, delegated = false, input: Record<string, unknown> = payload) =>
      applyBackendAction(state, "record-joy-mood", input, actorId, state.now, delegated);
    expect(() => record()).toThrow();
    expect(() => record("u-sophie")).toThrow();
    expect(() => record("u-lea")).toThrow();
    expect(() => record("u-marie", true)).toThrow();
    expect(() => record("u-marie", false, { ...payload, mood: "unknown" })).toThrow();
    expect(() => record("u-marie", false, { ...payload, checkInId: "" })).toThrow();
    expect(state.moodCheckIns).toEqual([]);
    record("u-marie");
    expect(parseStatePayload(JSON.stringify(state)).moodCheckIns).toEqual([
      { id: payload.checkInId, seniorId: "u-marie", mood: "low", createdAt: state.now },
    ]);
  });

  it("adds missing catalogue entries to a version 4 database and preserves existing records", () => {
    const seed = createSeed();
    const existing = seed.activities.find((activity) => activity.id === "a11")!;
    const missing = seed.activities.filter((activity) => ["a13", "a23"].includes(activity.id));
    const addedIds = new Set([existing.id, ...missing.map((activity) => activity.id)]);
    const oldActivities = seed.activities.filter((activity) => !addedIds.has(activity.id));
    const updated = { ...existing, capacity: 6 };
    const legacy = { ...seed, version: 4, activities: [...oldActivities, updated] };

    const migrated = parseStatePayload(JSON.stringify(legacy));
    expect(migrated).toEqual({ ...legacy, version: seed.version, activities: [...legacy.activities, ...missing] });
    expect(parseStatePayload(migrated)).toEqual(migrated);
  });

  it("localizes existing demo activities for Paris without changing booking logistics or custom activities", () => {
    const seed = createSeed();
    const paris = seed.activities.find((activity) => activity.id === "a3")!;
    const activity = { ...paris, title: "Town park walk", place: "Town square", capacity: 9, priceCents: 600 };
    const custom = { ...activity, id: "custom", title: "Sunday event" };
    const legacy = {
      ...seed,
      version: 12,
      activities: [...seed.activities.map((item) => (item.id === "a3" ? activity : item)), custom],
    };

    const migrated = parseStatePayload(legacy);
    expect(migrated.activities.find((item) => item.id === "a3")).toEqual({ ...paris, capacity: 9, priceCents: 600 });
    expect(migrated.activities.find((item) => item.id === "custom")).toEqual(custom);
    expect(migrated.registrations).toEqual(legacy.registrations);
    expect(migrated.missions).toEqual(legacy.missions);
    expect(parseStatePayload(migrated)).toEqual(migrated);

    const concert = seed.activities.find(({ id }) => id === "a13")!;
    const temporary = { ...concert, title: "Acoustic concert in the Latin Quarter", demo: true };
    expect(parseStatePayload({ ...seed, version: 13, activities: [temporary] }).activities[0]).toEqual(concert);
  });

  it("adds admission prices to version 5 activities while preserving existing records", () => {
    const seed = createSeed();
    const activities = seed.activities.map(({ priceCents: _price, ...activity }) => activity);
    const extra = { ...activities[0], id: "custom" };
    const legacy = { ...seed, version: 5, activities: [...activities, extra] };

    expect(parseStatePayload(legacy)).toEqual({
      ...seed,
      activities: [...seed.activities, { ...extra, priceCents: 0 }],
    });
  });

  it("keeps separate browser identities and strips private report fields from the HTTP response", async () => {
    const state = createSeed();
    const mission = state.missions.find((item) => item.seniorId === "u-marie")!;
    mission.visitReport = { summary: "Private outing notes", shareReportWithSenior: false, sharedAt: state.now };
    const load = vi.spyOn(appStateStore, "load").mockResolvedValue(state);
    const transact = vi.spyOn(appStateStore, "transact").mockImplementation(async (mutator) => ({ result: mutator(state), state }));
    const url = "http://localhost/api/backend";
    const login = (userId: string) =>
      POST(new NextRequest(url, { method: "POST", body: JSON.stringify({ action: "login-as-demo", payload: { userId } }) }));
    try {
      const family = await login("u-sophie");
      const senior = await login("u-marie");
      const familyCookie = family.headers.get("set-cookie")!;
      const seniorCookie = senior.headers.get("set-cookie")!;
      expect(familyCookie).toMatch(/HttpOnly/i);
      const familyRes = await GET(new NextRequest(url, { headers: { cookie: familyCookie.split(";")[0] } }));
      const seniorRes = await GET(new NextRequest(url, { headers: { cookie: seniorCookie.split(";")[0] } }));
      expect(await familyRes.json()).toMatchObject({
        state: {
          currentUserId: "u-sophie",
          missions: expect.arrayContaining([expect.objectContaining({ id: mission.id, visitReport: mission.visitReport })]),
        },
      });
      const seniorState = (await seniorRes.json()).state;
      expect(seniorState.currentUserId).toBe("u-marie");
      expect(seniorState.missions.find((item: { id: string }) => item.id === mission.id)).not.toHaveProperty("visitReport");
      expect(seniorState).not.toHaveProperty("sessions");
      const anonymous = await GET(new NextRequest(url));
      expect(anonymous.headers.get("cache-control")).toBe("private, no-store");
      expect((await anonymous.json()).state).toMatchObject({
        currentUserId: null,
        users: [],
        missions: [],
        registrations: [],
        links: [],
        offers: [],
        payments: [],
        giftCards: [],
        notifications: [],
        chats: {},
        activities: state.activities,
      });
    } finally {
      load.mockRestore();
      transact.mockRestore();
    }
  });

  it("unlocks mission details only for the companion whose offer was accepted", async () => {
    const state = createSeed();
    const senior = state.users.find((user) => user.id === "u-paul")!;
    const mission = state.missions.find((item) => item.id === "m1")!;
    const nextSunday = new Date();
    nextSunday.setDate(nextSunday.getDate() + 7 - nextSunday.getDay());
    nextSunday.setHours(9, 45, 0, 0);
    mission.start = toLocalIso(nextSunday);
    mission.note = `Please meet me at ${mission.meetingPoint}`;
    state.missions.push({ ...mission, id: "second-request", meetingPoint: "Another private address", note: "Another private note" });
    const cookie = (id: string) => `${SESSION_COOKIE}=${createSession(state, id, undefined)}`;
    const karim = cookie("u-karim");
    const lea = cookie("u-lea");
    const paul = cookie(senior.id);
    const sophie = cookie("u-sophie");
    const load = vi.spyOn(appStateStore, "load").mockResolvedValue(state);
    const transact = vi.spyOn(appStateStore, "transact").mockImplementation(async (mutator) => ({ result: mutator(state), state }));
    const url = "http://localhost/api/backend";
    const get = async (cookie: string): Promise<State> => (await (await GET(new NextRequest(url, { headers: { cookie } }))).json()).state;
    const post = (cookie: string, action: string, payload: object) =>
      POST(new NextRequest(url, { method: "POST", headers: { cookie }, body: JSON.stringify({ action, payload }) }));

    try {
      const beforeOffer = await get(karim);
      expect(missionById(beforeOffer, mission.id)).toMatchObject({
        meetingPoint: "",
        note: "",
        start: mission.start,
        status: "open",
      });
      expect(beforeOffer.users.find((user) => user.id === senior.id)).toMatchObject({
        firstName: senior.firstName,
        lastName: "",
        interests: senior.interests,
        email: "",
      });
      expect(beforeOffer.users.find((user) => user.id === senior.id)).not.toHaveProperty("inviteCode");
      expect(JSON.stringify(beforeOffer)).not.toContain(mission.meetingPoint);
      expect(JSON.stringify(beforeOffer)).not.toContain(senior.lastName);
      const unrelated = await get(sophie);
      expect(missionById(unrelated, mission.id)).toBeUndefined();
      expect(unrelated.links.every((link) => link.familyId === "u-sophie")).toBe(true);
      expect(unrelated.notifications.every((n) => n.userId === "u-sophie")).toBe(true);
      expect((await get(`${SESSION_COOKIE}=${"0".repeat(64)}`)).missions).toEqual([]);

      const karimOffer = await post(karim, "offer-help", { missionId: mission.id, companionId: "u-karim" });
      expect(karimOffer.status).toBe(200);
      const pending = (await karimOffer.json()).state as State;
      expect(pending.offers).toEqual([expect.objectContaining({ companionId: "u-karim", status: "pending" })]);
      expect(missionById(pending, mission.id)).not.toHaveProperty("seniorLastName");
      expect(JSON.stringify(pending)).not.toContain(mission.meetingPoint);
      expect((await post(lea, "offer-help", { missionId: mission.id, companionId: "u-lea" })).status).toBe(200);

      const offerId = pending.offers[0].id;
      expect((await post(sophie, "accept-offer", { offerId })).ok).toBe(false);
      expect((await post(paul, "accept-offer", { offerId })).status).toBe(200);
      const assigned = await get(karim);
      const assignedMission = missionById(assigned, mission.id)!;
      expect(assignedMission).toMatchObject({ meetingPoint: mission.meetingPoint, seniorLastName: senior.lastName, note: mission.note });
      expect(missionForCompanion(assigned, assignedMission, "u-karim").seniorLastName).toBe(senior.lastName);
      expect(missionById(assigned, "second-request")).not.toHaveProperty("seniorLastName");
      expect(assigned.users.find((user) => user.id === senior.id)?.lastName).toBe("");
      expect(assigned.payments).toEqual([]);
      const declined = await get(lea);
      const declinedMission = missionById(declined, mission.id)!;
      expect(declinedMission.meetingPoint).toBe("");
      expect(declinedMission).not.toHaveProperty("seniorLastName");
      expect(declined.offers).toContainEqual(expect.objectContaining({ missionId: mission.id, companionId: "u-lea", status: "declined" }));
      expect(JSON.stringify(declined)).not.toContain(mission.meetingPoint);

      const linked = await post(sophie, "link-by-code", { familyId: "u-sophie", code: senior.inviteCode, relation: "friend" });
      expect(await linked.json()).toMatchObject({
        result: { seniorId: senior.id },
        state: { missions: expect.arrayContaining([expect.objectContaining({ id: mission.id, meetingPoint: mission.meetingPoint })]) },
      });
    } finally {
      load.mockRestore();
      transact.mockRestore();
    }
  });

  it("restricts profile edits to the account owner and to editable fields", () => {
    const state = createSeed();
    expect(() => applyBackendAction(state, "update-profile", { userId: "u-marie", patch: { firstName: "Changed" } })).toThrow();
    expect(() => applyBackendAction(state, "update-profile", { userId: "u-marie", patch: { firstName: "Changed" } }, "u-karim")).toThrow();
    expect(() =>
      applyBackendAction(state, "update-profile", { userId: "u-karim", patch: { role: "family", passwordHash: "changed" } }, "u-karim"),
    ).toThrow();
    applyBackendAction(state, "update-profile", { userId: "u-karim", patch: { firstName: "Updated" } }, "u-karim");
    expect(state.users.find((user) => user.id === "u-karim")).toMatchObject({ firstName: "Updated", role: "companion" });
  });

  it("persists the app state and keeps the signup flow valid on the backend layer", async () => {
    const dir = mkdtempSync(join(tmpdir(), "joyto-backend-"));
    const file = join(dir, "state.json");
    files.push(file);

    const store = createBackendStore(file);
    const result = await store.mutate((draft) => {
      const res = signUp(draft, {
        role: "senior",
        email: "backend@test.com",
        passwordHash: "demo-hash",
        firstName: "Backend",
        lastName: "User",
        sector: "centre",
        interests: ["culture"],
      });
      return res;
    });

    expect(result.ok).toBe(true);

    const persisted = await store.load();
    expect(persisted.users.some((user) => user.email === "backend@test.com")).toBe(true);
    expect(persisted.currentUserId).toBe(result.ok ? result.userId : null);
  });

  it("serializes concurrent backend mutations without losing either account", async () => {
    const dir = mkdtempSync(join(tmpdir(), "joyto-backend-concurrent-"));
    const file = join(dir, "state.json");
    files.push(file);

    const store = createBackendStore(file);
    const createAccount = (email: string) =>
      store.transact((draft) =>
        signUp(draft, {
          role: "senior",
          email,
          passwordHash: "test-hash",
          firstName: "Concurrent",
          lastName: "User",
          sector: "centre",
          interests: [],
        }),
      );

    const results = await Promise.all([createAccount("one@test.local"), createAccount("two@test.local")]);
    const persisted = await store.load();

    expect(results.every(({ result }) => result.ok)).toBe(true);
    expect(new Set(results.map(({ result }) => (result.ok ? result.userId : ""))).size).toBe(2);
    expect(persisted.users.map((user) => user.email)).toEqual(expect.arrayContaining(["one@test.local", "two@test.local"]));
  });
});
