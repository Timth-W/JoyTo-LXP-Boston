import { afterEach, describe, expect, it, vi } from "vitest";
import { activityTurn } from "../ai/activity-intent";
import { demoAssistant } from "../ai/demo";
import { buildUserContent } from "../ai/prompt";
import type { AssistantRequest, Candidate } from "../ai/schema";
import { joyActivityOptions } from "../joy/proposals";
import { joyActivitySearchSchema } from "../joy/realtime";
import { rankActivitySearch } from "../matching";
import { createSeed } from "../seed";

const candidates: Candidate[] = [
  { id: "rose", title: "Taille des rosiers", category: "gardening", start: "2026-11-28T14:00" },
  { id: "choir", title: "Chorale des voisins", category: "music", start: "2026-11-28T10:00" },
  { id: "jazz", title: "Concert de jazz", category: "music", start: "2026-11-28T19:00" },
  {
    id: "concert",
    title: "Concert acoustique",
    category: "music",
    start: "2026-12-09T16:00",
    description: "Un duo de guitare et de violon.",
  },
  { id: "walk", title: "Balade dans le parc", category: "walk", start: "2026-11-28T15:00" },
].map((activity) => ({ ...activity, place: "Private test address", seatsLeft: 1, attendees: [] }) as Candidate);

function request(message: string, previous: string[] = [], locale: AssistantRequest["locale"] = "fr"): AssistantRequest {
  return {
    locale,
    today: "2026-11-25T12:00",
    message,
    history: previous.map((text) => ({ from: "user", text })),
    profile: { firstName: "Marie", interests: ["gardening"], availability: ["sat-pm"], sector: "gardens" },
    candidates,
  };
}

const ids = (req: AssistantRequest) => demoAssistant(req).suggestions.map(({ activityId }) => activityId);

afterEach(() => vi.useRealTimers());

describe("Joy's activity search", () => {
  it("uses the conversation before the profile and keeps the subject when the user adds a constraint", () => {
    expect(ids(request("Je veux écouter de la musique"))).toEqual(["jazz", "choir", "concert"]);
    expect(ids(request("Et samedi matin ?", ["De la musique"]))).toEqual(["choir"]);
    expect(ids(request("Et samedi après-midi ?", ["De la musique"]))).toEqual([]);
    expect(ids(request("Plutôt une balade", ["De la musique", "Samedi après-midi"]))).toEqual(["walk"]);
    expect(ids(request("Une autre activité ?", ["De la musique", "Samedi matin"]))).toEqual(["choir"]);
  });

  it("handles exclusions, specific interests, and a date or time that changes the request", () => {
    expect(ids(request("Pas de jardinage, je préfère un concert le 9 décembre"))).toEqual(["concert"]);
    expect(ids(request("I want to sing on Saturday", [], "en"))).toEqual(["choir"]);
    expect(ids(request("Du jazz samedi soir"))).toEqual(["jazz"]);
    expect(ids(request("Pas le matin", ["De la musique samedi matin"]))).toEqual(["jazz"]);
    expect(ids(request("Pas samedi finalement", ["De la musique samedi"]))).toEqual(["concert"]);
    expect(ids(request("Demain ?", ["De la musique"]))).toEqual([]);
    expect(ids(request("De la musique, mais pas le 9 décembre"))).not.toContain("concert");
    expect(ids(request("Un concert de guitare"))).toEqual(["concert"]);
    expect(ids(request("Un concert au café"))).toEqual(["jazz", "concert"]);
    expect(ids(request("Du blues"))).toEqual([]);
  });

  it("keeps nearby suggestions within the current week and excludes activities already shown after a refusal", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-01T15:00"));
    const state = createSeed();
    const senior = state.users.find(({ id }) => id === "u-marie")!;
    const message = "Il y a une activité de groupe près de chez moi cette semaine ?";
    const today = "2026-12-01T15:00";
    const { search } = activityTurn({ ...request(message), today });
    expect(search).toMatchObject({ nearby: true, date: "2026-11-30", throughDate: "2026-12-06" });
    const ranked = rankActivitySearch(state, senior, search);
    expect(ranked.map(({ item }) => item.id)).toEqual(expect.arrayContaining(["a9", "a16"]));
    expect(ranked.every(({ item }) => item.sector === senior.sector && item.start < "2026-12-07")).toBe(true);
    const shown = joyActivityOptions(ranked.map(({ item }) => item)).map(({ id }) => id);
    const next = activityTurn({ ...request("non", [message]), today });
    expect(next.understood).toBe(true);
    const alternatives = rankActivitySearch(state, senior, next.search, undefined, shown);
    expect(alternatives.length).toBeGreaterThan(0);
    expect(alternatives.every(({ item }) => !shown.includes(item.id))).toBe(true);
    state.activities.find(({ id }) => id === "a9")!.capacity = 0;
    expect(rankActivitySearch(state, senior, search).map(({ item }) => item.id)).not.toContain("a9");
  });

  it("resolves a spoken date correction and keeps card and museum searches specific", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-01T15:00"));
    const state = createSeed();
    const senior = state.users.find(({ id }) => id === "u-marie")!;
    const today = "2026-12-01T15:00";
    const search = (message: string) => activityTurn({ ...request(message), today });
    const sunday = search("Samedi… non, dimanche matin");
    expect(sunday.search).toMatchObject({ days: ["sun"], moment: "am", date: "2026-12-06" });
    expect(rankActivitySearch(state, senior, sunday.search).map(({ item }) => item.id)).toEqual(["a26"]);
    const cards = search("jeudi aprem qqn pr jouer aux cartes");
    expect(cards.intent).toMatchObject({ days: ["thu"], moment: "pm", wantsCompanion: true });
    expect(rankActivitySearch(state, senior, cards.search).map(({ item }) => item.id)).toEqual(["a25"]);
    const museum = search("Can someone take me to a museum on Saturday?");
    expect(museum.intent.wantsCompanion).toBe(true);
    expect(rankActivitySearch(state, senior, museum.search).map(({ item }) => item.id)).toEqual(["a24"]);
  });

  it("asks when the request is vague and does not send older messages or catalogue addresses to the model", () => {
    const req = request("Je ne sais pas", ["Private history text"]);
    expect(demoAssistant(req)).toMatchObject({ reply: "Quel genre d’activité vous ferait plaisir ?", suggestions: [] });
    const content = buildUserContent(req, { categories: ["music"] });
    expect(content).toContain('"categories":["music"]');
    expect(content).not.toContain("Private history text");
    expect(content).not.toContain("Private test address");
  });

  it("applies the voice tool's criteria before ranking and leaves unrelated activities out", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-25T12:00"));
    const state = createSeed();
    const senior = state.users.find(({ id }) => id === "u-marie")!;
    const search = joyActivitySearchSchema.parse({ categories: ["music"], date: "2026-12-09", moment: "pm", terms: ["guitar"] });
    expect(rankActivitySearch(state, senior, search, 2).map(({ item }) => item.id)).toEqual(["a13"]);
    expect(rankActivitySearch(state, senior, { ...search, moment: "am" }, 2)).toEqual([]);
    expect(rankActivitySearch(state, senior, search, 2, ["a13"])).toEqual([]);
  });

  it("offers both prices in the requested category even if the assistant only recommends a paid activity", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-30T09:00"));
    const state = createSeed();
    const senior = state.users.find(({ id }) => id === "u-marie")!;
    const { search } = activityTurn({ ...request("I want listen music", [], "en"), today: "2026-11-30T09:00" });
    const ranked = rankActivitySearch(state, senior, search).map(({ item }) => item);

    expect(joyActivityOptions(ranked, ["a21", "a12"]).map(({ id, priceCents }) => [id, priceCents])).toEqual([
      ["a13", 0],
      ["a21", 1200],
    ]);

    const otherResults = rankActivitySearch(state, senior, search, undefined, ["a13"]).map(({ item }) => item);
    expect(joyActivityOptions(otherResults).map(({ id }) => id)).toEqual(["a21"]);
  });
});
