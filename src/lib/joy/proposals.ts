/**
 * Joy's proposals: what Joy talks about when the conversation starts.
 * Built from the data only (no AI, no text): screens and the voice engine turn them into
 * sentences in the user's language. Nothing here books anything: every proposal needs a tap.
 */
import { addMinutes, dateAfter, daysBetween, slotOf, weekRange } from "../format";
import { matchesActivityTiming, rankActivities, rankMissions, type ActivitySearch } from "../matching";
import { activityById, attendees, isPast, nextCompanionMission, pendingOffers, seniorsOf, upcomingOutings, userById } from "../selectors";
import type { Activity, Intent, JoyMood, State, User } from "../types";

export type Proposal =
  /** Sign up to an activity. */
  | { id: string; kind: "join"; seniorId: string; activityId: string; mates: string[] }
  /** Book a paid companion to go to an activity (or for a walk when activityId is null). */
  | { id: string; kind: "book"; seniorId: string; activityId: string | null; visitStart?: string }
  /** Companions offered to help: accept one. */
  | { id: string; kind: "answer"; seniorId: string; missionId: string }
  /** Something already planned soon: just a reminder. */
  | { id: string; kind: "upcoming"; seniorId: string; date: string; activityId: string | null; missionId: string | null }
  /** Companion side: an outing looking for someone. */
  | { id: string; kind: "mission"; missionId: string };

export type ProposalKind = Proposal["kind"];

export function joyWeekAgenda(s: State, senior: User) {
  const week = weekRange(s.now);
  return upcomingOutings(s, senior.id).filter(
    (outing) => matchesActivityTiming(outing.date, week) && (outing.kind === "activity" || outing.mission.status === "confirmed"),
  );
}

export function visitProposal(s: State, senior: User, timing: ActivitySearch): Extract<Proposal, { kind: "book" }> | undefined {
  const starts: string[] = [];
  const firstDate = timing.date && timing.date > s.now.slice(0, 10) ? `${timing.date}T00:00` : s.now;
  for (let offset = 0; offset < 14; offset++) {
    const date = dateAfter(firstDate, offset);
    for (const time of ["10:30", "14:30", "18:30"]) {
      const start = `${date}T${time}`;
      if (start > s.now && matchesActivityTiming(start, timing)) starts.push(start);
    }
  }
  const visitStart = starts.find((start) => senior.availability.includes(slotOf(start))) ?? starts[0];
  return visitStart
    ? { id: `visit:${senior.id}:${visitStart}`, kind: "book", seniorId: senior.id, activityId: null, visitStart }
    : undefined;
}

export function bookingForProposal(s: State, proposal: Extract<Proposal, { kind: "book" }>) {
  const activity = activityById(s, proposal.activityId);
  return {
    type: activity ? ("activity" as const) : proposal.visitStart ? ("company" as const) : ("walk" as const),
    start: activity ? addMinutes(activity.start, -15) : (proposal.visitStart ?? `${dateAfter(s.now, 2)}T14:30`),
    durationMin: activity ? 150 : 90,
  };
}

const EASY_OUTING_INTENT: Intent = {
  categories: ["coffee", "walk", "gardening"],
  days: [],
  moment: null,
  wantsCompanion: false,
  wantsGroup: false,
};

export function joyMoodProposals(s: State, senior: User, mood: JoyMood): Proposal[] {
  return rankActivities(s, senior, mood === "low" ? EASY_OUTING_INTENT : undefined, mood === "good" ? 3 : 2).map(({ item }) =>
    joinProposal(s, senior, item.id),
  );
}

/** Reminders only for what happens within the next two days. */
const SOON_DAYS = 2;
const MAX = 4;

function seniorProposals(s: State, senior: User): Proposal[] {
  const list: Proposal[] = [];

  for (const m of s.missions.filter((x) => x.seniorId === senior.id && x.status === "open" && !isPast(s, x.start))) {
    if (pendingOffers(s, m.id).length) list.push({ id: `answer:${m.id}`, kind: "answer", seniorId: senior.id, missionId: m.id });
  }

  const soon = upcomingOutings(s, senior.id).find((i) => daysBetween(s.now.slice(0, 10), i.date.slice(0, 10)) <= SOON_DAYS);
  if (soon) {
    list.push({
      id: `upcoming:${soon.kind === "activity" ? soon.activity.id : soon.mission.id}`,
      kind: "upcoming",
      seniorId: senior.id,
      date: soon.date,
      activityId: soon.kind === "activity" ? soon.activity.id : soon.mission.activityId,
      missionId: soon.kind === "mission" ? soon.mission.id : null,
    });
  }

  // Order matters: Joy reads the first ones aloud ("…would you like to join X? Or would you
  // like someone to go with you?"), then the second activity is offered if the person says no.
  const [first, second] = rankActivities(s, senior, undefined, 2);
  if (first) list.push(joinProposal(s, senior, first.item.id));
  list.push({ id: `book:${first?.item.id ?? "walk"}`, kind: "book", seniorId: senior.id, activityId: first?.item.id ?? null });
  if (second) list.push(joinProposal(s, senior, second.item.id));

  return list.slice(0, MAX);
}

function familyProposals(s: State, family: User, seniorId?: string): Proposal[] {
  const senior = seniorId ? userById(s, seniorId) : seniorsOf(s, family.id)[0];
  if (!senior) return [];
  const list: Proposal[] = [];

  for (const m of s.missions.filter((x) => x.seniorId === senior.id && x.status === "open" && !isPast(s, x.start))) {
    if (pendingOffers(s, m.id).length) list.push({ id: `answer:${m.id}`, kind: "answer", seniorId: senior.id, missionId: m.id });
  }
  const soon = upcomingOutings(s, senior.id).find((i) => daysBetween(s.now.slice(0, 10), i.date.slice(0, 10)) <= SOON_DAYS);
  if (soon) {
    list.push({
      id: `upcoming:${soon.kind === "activity" ? soon.activity.id : soon.mission.id}`,
      kind: "upcoming",
      seniorId: senior.id,
      date: soon.date,
      activityId: soon.kind === "activity" ? soon.activity.id : soon.mission.activityId,
      missionId: soon.kind === "mission" ? soon.mission.id : null,
    });
  }
  const top = rankActivities(s, senior, undefined, 1)[0];
  list.push({ id: `book:${top?.item.id ?? "walk"}`, kind: "book", seniorId: senior.id, activityId: top?.item.id ?? null });
  return list.slice(0, MAX);
}

function companionProposals(s: State, companion: User): Proposal[] {
  const list: Proposal[] = [];
  const confirmed = nextCompanionMission(s, companion.id);
  if (confirmed && daysBetween(s.now.slice(0, 10), confirmed.start.slice(0, 10)) <= SOON_DAYS) {
    list.push({
      id: `upcoming:${confirmed.id}`,
      kind: "upcoming",
      seniorId: confirmed.seniorId,
      date: confirmed.start,
      activityId: confirmed.activityId,
      missionId: confirmed.id,
    });
  }
  for (const r of rankMissions(s, companion).slice(0, 3)) {
    const offered = s.offers.some((o) => o.missionId === r.item.id && o.companionId === companion.id && o.status === "pending");
    if (!offered) list.push({ id: `mission:${r.item.id}`, kind: "mission", missionId: r.item.id });
  }
  return list.slice(0, MAX);
}

/** Proposals for the signed-in user. For relatives, seniorId picks which loved one. */
export function proposalsFor(s: State, user: User, seniorId?: string): Proposal[] {
  if (user.role === "senior") return seniorProposals(s, user);
  if (user.role === "family") return familyProposals(s, user, seniorId);
  return companionProposals(s, user);
}

/** Upcoming outings can be recalled in conversation. Suggestions offer new actions. */
export function joySuggestions(
  proposals: readonly Proposal[],
  activityIds: readonly string[] | null = null,
  accompanied = false,
): Proposal[] {
  return proposals.filter((proposal) =>
    activityIds === null
      ? proposal.kind !== "upcoming"
      : proposal.kind === (accompanied ? "book" : "join") && proposal.activityId !== null && activityIds.includes(proposal.activityId),
  );
}

/** Pick one eligible activity per price tier, giving the assistant's ranked IDs priority. */
export function joyActivityOptions(activities: readonly Activity[], preferredIds: readonly string[] = []): Activity[] {
  const byId = new Map(activities.map((activity) => [activity.id, activity]));
  const preferred = preferredIds.flatMap((id) => {
    const activity = byId.get(id);
    return activity ? [activity] : [];
  });
  const ranked = [...preferred, ...activities];
  return [ranked.find((activity) => activity.priceCents === 0), ranked.find((activity) => activity.priceCents > 0)].filter(
    (activity) => activity !== undefined,
  );
}

/** Extra "join" proposals for activities found during the conversation. */
export function joinProposal(s: State, senior: User, activityId: string): Proposal {
  const mates = attendees(s, activityId)
    .filter((u) => u.id !== senior.id && u.interests.some((i) => senior.interests.includes(i)))
    .map((u) => u.firstName);
  return { id: `join:${activityId}`, kind: "join", seniorId: senior.id, activityId, mates };
}
