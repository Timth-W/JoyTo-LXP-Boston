import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { makeFormatters } from "@/i18n";
import { en } from "@/i18n/en";
import { fr } from "@/i18n/fr";
import { register } from "../actions";
import { activityTurn, joyTextIntent } from "../ai/activity-intent";
import { bookingForProposal, joyMoodProposals, joySuggestions, proposalsFor, visitProposal } from "../joy/proposals";
import { isFallEmergency } from "../joy/safety";
import { agendaReply, greeting, when } from "../joy/script";
import { createSeed } from "../seed";
import { userById } from "../selectors";
import type { State } from "../types";

const seed = (): State => structuredClone(createSeed());
const EN = { t: en, f: makeFormatters("en", en), locale: "en" as const };
const FR = { t: fr, f: makeFormatters("fr", fr), locale: "fr" as const };

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-11-12T10:00:00"));
});

afterEach(() => vi.useRealTimers());

it("recognizes a fall with inability to get up in French and English", () => {
  expect(isFallEmergency("Je suis tombée, je n’arrive pas à me relever")).toBe(true);
  expect(isFallEmergency("J'ai fait une chute et je ne peux pas me relever.")).toBe(true);
  expect(isFallEmergency("I've fallen and I can't get back up.")).toBe(true);
  expect(isFallEmergency("Je suis tombée hier, je voudrais une balade jeudi.")).toBe(false);
  expect(isFallEmergency("I can't get up early on Saturday.")).toBe(false);
});

describe("Joy proposals", () => {
  it("only suggests outings to family even when there is no legacy outing credit", () => {
    const s = seed();
    s.giftCards = [];
    const sophie = userById(s, "u-sophie")!;
    expect(joySuggestions(proposalsFor(s, sophie))).toEqual([expect.objectContaining({ kind: "book", seniorId: "u-marie" })]);
  });

  it("clarifies an unspecified visit and prepares a company visit in the requested week without booking it", () => {
    const s = seed();
    s.now = "2026-12-01T15:00";
    const marie = userById(s, "u-marie")!;
    expect(joyTextIntent("J’aimerais que quelqu’un vienne jeudi après-midi", [])).toMatchObject({ visit: true, visitPurpose: false });
    const message = "Réserve une visite pour ma mère la semaine prochaine";
    expect(joyTextIntent(message, []).visit).toBe(true);
    const { search } = activityTurn({ message, history: [], today: s.now });
    const draft = visitProposal(s, marie, search)!;
    expect(bookingForProposal(s, draft)).toMatchObject({ type: "company", durationMin: 90 });
    expect(draft.visitStart! >= "2026-12-07" && draft.visitStart! < "2026-12-14").toBe(true);
    expect(s.missions).toEqual(seed().missions);
    expect(s.payments).toEqual(seed().payments);
  });

  it("answers the weekly agenda using only the senior's upcoming reservations", () => {
    const s = seed();
    const marie = userById(s, "u-marie")!;
    expect(joyTextIntent("Qu’est-ce que j’ai de prévu cette semaine ?", []).agenda).toBe(true);
    expect(agendaReply(s, marie, FR)).toBe("Cette semaine, vous avez Thé et mots croisés, demain à 17 h.");
    s.now = "2026-12-01T15:00";
    expect(agendaReply(s, marie, FR)).toBe(FR.t.joy.agenda.empty);
  });

  it("reminds Marie of tomorrow and suggests activities and a companion", () => {
    const s = seed();
    const marie = userById(s, "u-marie")!;
    const ids = proposalsFor(s, marie).map((p) => p.id);
    expect(ids[0]).toBe("upcoming:a10");
    expect(ids).toContain("join:a1");
    expect(ids.some((id) => id.startsWith("book:"))).toBe(true);
  });

  it("drops an activity once the senior has signed up", () => {
    const s = seed();
    const marie = userById(s, "u-marie")!;
    expect(joySuggestions(proposalsFor(s, marie)).map((p) => p.id)).toContain("join:a1");
    register(s, "a1", marie.id, "assistant");
    const proposals = proposalsFor(s, marie);
    expect(proposals.some((p) => p.id === "upcoming:a10")).toBe(true);
    const suggestions = joySuggestions(proposals);
    expect(suggestions.length).toBeGreaterThan(0);
    const activityIds = suggestions.flatMap((p) => ("activityId" in p && p.activityId ? [p.activityId] : []));
    expect(activityIds).not.toContain("a10");
    expect(activityIds).not.toContain("a1");
  });

  it("prioritizes a gentler outing after a low check-in while respecting registrations and capacity", () => {
    const s = seed();
    const marie = userById(s, "u-marie")!;
    s.activities = s.activities.filter((activity) => ["a1", "a2"].includes(activity.id));
    s.registrations = [];
    expect(joyMoodProposals(s, marie, "low").map((proposal) => proposal.id)).toEqual(["join:a1"]);
    register(s, "a1", marie.id, "catalogue");
    expect(joyMoodProposals(s, marie, "low").map((proposal) => proposal.id)).toEqual(["join:a2"]);
    s.activities.find((activity) => activity.id === "a2")!.capacity = 0;
    expect(joyMoodProposals(s, marie, "low")).toEqual([]);
  });

  it("talks to relatives about their loved one and to companions about missions", () => {
    const s = seed();
    const sophie = userById(s, "u-sophie")!;
    expect(proposalsFor(s, sophie).every((p) => !("seniorId" in p) || p.seniorId === "u-marie")).toBe(true);
    expect(proposalsFor(s, userById(s, "u-karim")!).map((p) => p.id)).toContain("mission:m1");
  });

  it("opens with one short question even when several proposals are available", () => {
    const s = seed();
    const marie = userById(s, "u-marie")!;
    const list = proposalsFor(s, marie);
    expect(list.length).toBeGreaterThan(1);
    expect(greeting(s, marie, list, EN)).toBe("Hello Marie! What would you like to do?");
    expect(greeting(s, marie, list, FR)).toBe("Bonjour Marie ! Qu’aimeriez-vous faire ?");
    expect(greeting(s, marie, [], EN)).toBe("Hello Marie! What would you like to do?");
  });

  it("formats dates and times in both languages", () => {
    const s = seed();
    expect(when("2026-11-14T14:30", s.now, EN).replace(/\s/g, " ")).toBe("on Saturday at 2:30 pm");
    expect(when("2026-11-28T14:00", s.now, FR)).toBe("le samedi 28 novembre à 14 h");
  });
});
