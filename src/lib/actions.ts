/**
 * Business actions. Each action receives a copy of the state and changes it.
 * They are dispatched by the backend API inside a store transaction.
 * Actions never write text: notifications store a type and ids, translated at display time.
 */
import { createHash, randomBytes } from "node:crypto";
import { DEMO_LATER, DEMO_NOW } from "./constants";
import { generateInviteCode, normalizeEmail } from "./auth";
import { weekRange } from "./format";
import { isCompatible } from "./matching";
import { cancellationOutcome, splitPayment } from "./pricing";
import {
  defaultAutoAcceptVerifiedCompanion,
  activityById,
  canAccessSeniorHealth,
  canRecordJoyMood,
  canSetSeniorHealthSharing,
  findSeniorByCode,
  findUserByEmail,
  familyOf,
  giftMinutesLeft,
  isLinked,
  isPast,
  missionById,
  offersFor,
  paymentFor,
  seatsLeft,
  userById,
} from "./selectors";
import type {
  ChatMessage,
  JoyMood,
  Mission,
  NotificationParams,
  NotificationType,
  OutingType,
  Relation,
  Role,
  SectorId,
  State,
  User,
} from "./types";

export const nextId = (s: State, prefix: string) => `${prefix}${++s.seq}`;

export function notify(s: State, userId: string, type: NotificationType, params: NotificationParams, href: string) {
  if (userById(s, userId)?.managed) return;
  s.notifications.push({ id: nextId(s, "n"), userId, type, params, href, read: false, createdAt: s.now });
}

/* ---------- Accounts and session ---------- */

export type AuthError = "emailTaken" | "credentials" | "code" | "alreadyLinked";

export interface SignUpInput {
  role: Role;
  email: string;
  /** Already hashed by lib/auth.ts (demo only: in production the backend handles passwords). */
  passwordHash: string;
  firstName: string;
  lastName: string;
  sector: SectorId;
  interests: User["interests"];
  /** Family only: invite code of the senior to link right away. */
  inviteCode?: string;
  relation?: Relation;
}

export function uniqueInviteCode(s: State): string {
  let code = generateInviteCode();
  while (s.users.some((u) => u.inviteCode === code)) code = generateInviteCode();
  return code;
}

/** Creates the account and opens the session. Returns an error code or the new user id. */
export function signUp(s: State, input: SignUpInput): { ok: true; userId: string } | { ok: false; error: AuthError } {
  const email = normalizeEmail(input.email);
  if (findUserByEmail(s, email)) return { ok: false, error: "emailTaken" };
  const invitation = input.role === "family" && input.inviteCode ? findFamilyInvitation(s, input.inviteCode) : undefined;
  if (input.role === "family" && input.inviteCode && !invitation) return { ok: false, error: "code" };

  const user: User = {
    id: nextId(s, "u-"),
    role: input.role,
    email,
    passwordHash: input.passwordHash,
    firstName: input.firstName.trim(),
    lastName: input.lastName.trim(),
    bio: "",
    sector: input.sector,
    interests: input.interests,
    availability: [],
    createdAt: s.now,
  };
  if (input.role === "senior") user.inviteCode = uniqueInviteCode(s);
  if (input.role === "companion") user.companion = { sectors: [input.sector], verified: false };
  s.users.push(user);
  s.currentUserId = user.id;
  notify(
    s,
    user.id,
    "welcome",
    {},
    input.role === "senior" ? "/senior/profile" : input.role === "companion" ? "/companion/profile" : "/family/profile",
  );
  if (invitation) redeemFamilyInvitation(s, invitation, user.id, input.relation ?? "other");
  return { ok: true, userId: user.id };
}

export function login(s: State, email: string, passwordHash: string): { ok: true; user: User } | { ok: false; error: AuthError } {
  const user = findUserByEmail(s, email);
  if (!user?.passwordHash || user.passwordHash !== passwordHash) return { ok: false, error: "credentials" };
  s.currentUserId = user.id;
  return { ok: true, user };
}

/** Demo only: open a demo profile without a password. */
export function loginAsDemo(s: State, userId: string) {
  const user = userById(s, userId);
  if (user?.demo && !user.managed) s.currentUserId = userId;
}

export function logout(s: State) {
  s.currentUserId = null;
}

export function toggleDemoTime(s: State) {
  s.now = s.now === DEMO_NOW ? DEMO_LATER : DEMO_NOW;
}

/* ---------- Family links ---------- */

export type ManagedSeniorInput = Pick<User, "firstName" | "lastName" | "sector"> & { relation: Relation };

export function addManagedSenior(s: State, familyId: string, input: ManagedSeniorInput): { seniorId: string } {
  if (userById(s, familyId)?.role !== "family") throw new Error("Only a family account can add a loved one.");
  const seniorId = nextId(s, "u-");
  s.users.push({
    id: seniorId,
    role: "senior",
    managed: true,
    firstName: input.firstName.trim(),
    lastName: input.lastName.trim(),
    bio: "",
    sector: input.sector,
    interests: [],
    availability: [],
    createdAt: s.now,
  });
  linkFamily(s, seniorId, familyId, input.relation);
  return { seniorId };
}

function linkFamily(s: State, seniorId: string, familyId: string, relation: Relation): AuthError | null {
  if (isLinked(s, seniorId, familyId)) return "alreadyLinked";
  s.links.push({ id: nextId(s, "l"), seniorId, familyId, relation, createdAt: s.now });
  notify(s, seniorId, "familyLinked", { actorId: familyId }, "/senior/profile");
  notify(s, familyId, "familyConfirmed", { seniorId }, "/family");
  return null;
}

/** Called by a relative who enters the invite code of a senior. */
export function linkByCode(s: State, familyId: string, code: string, relation: Relation): AuthError | { seniorId: string } {
  const invitation = findFamilyInvitation(s, code);
  return invitation ? redeemFamilyInvitation(s, invitation, familyId, relation) : "code";
}

interface FamilyInvitation {
  senior: User;
  grantsAccess: boolean;
}

const hashAccessCode = (code: string) => createHash("sha256").update(code).digest("hex");

function findFamilyInvitation(s: State, input: string): FamilyInvitation | undefined {
  const code = input.trim().toUpperCase();
  if (!code.startsWith("JOY-ACCESS")) {
    const senior = findSeniorByCode(s, code);
    return senior ? { senior, grantsAccess: false } : undefined;
  }
  if (!/^JOY-ACCESS-[A-F0-9]{32}$/.test(code)) return undefined;
  const hash = hashAccessCode(code);
  const now = Date.now();
  const senior = s.users.find(
    (user) =>
      user.role === "senior" && !user.managed && user.seniorAccessInvite?.codeHash === hash && user.seniorAccessInvite.expiresAt > now,
  );
  return senior ? { senior, grantsAccess: true } : undefined;
}

function redeemFamilyInvitation(
  s: State,
  { senior, grantsAccess }: FamilyInvitation,
  familyId: string,
  relation: Relation,
): AuthError | { seniorId: string } {
  const error = linkFamily(s, senior.id, familyId, relation);
  if (error && !grantsAccess) return error;
  if (grantsAccess) {
    const link = s.links.find((item) => item.seniorId === senior.id && item.familyId === familyId)!;
    link.seniorAccessGranted = true;
    delete senior.seniorAccessInvite;
  }
  return { seniorId: senior.id };
}

export function redeemSeniorAccessFor(s: State, familyId: string, seniorId: string, code: string): boolean {
  if (!isLinked(s, seniorId, familyId)) return false;
  const invitation = findFamilyInvitation(s, code);
  if (!invitation?.grantsAccess || invitation.senior.id !== seniorId) return false;
  redeemFamilyInvitation(s, invitation, familyId, "other");
  return true;
}

export function createSeniorAccessInvite(s: State, seniorId: string): string {
  const senior = userById(s, seniorId);
  if (senior?.role !== "senior" || senior.managed) throw new Error("You cannot create this invitation.");
  const code = `JOY-ACCESS-${randomBytes(16).toString("hex").toUpperCase()}`;
  senior.seniorAccessInvite = { codeHash: hashAccessCode(code), expiresAt: Date.now() + 24 * 60 * 60 * 1000 };
  return code;
}

/** Either side can remove the link; the other side is told. */
export function unlinkFamily(s: State, linkId: string, byUserId: string) {
  const link = s.links.find((l) => l.id === linkId);
  if (!link || (link.seniorId !== byUserId && link.familyId !== byUserId)) return;
  if (userById(s, link.seniorId)?.managed) return;
  s.links = s.links.filter((l) => l.id !== linkId);
  clearFamilySeniorAccess(s, link.familyId, link.seniorId);
  const other = link.seniorId === byUserId ? link.familyId : link.seniorId;
  const href = other === link.seniorId ? "/senior/profile" : "/family/profile";
  notify(s, other, "familyRemoved", { actorId: byUserId }, href);
}

export function regenerateInviteCode(s: State, seniorId: string) {
  const u = userById(s, seniorId);
  if (u?.role === "senior" && !u.managed) u.inviteCode = uniqueInviteCode(s);
}

export function setFamilySeniorAccess(s: State, seniorId: string, linkId: string, granted: boolean) {
  const senior = userById(s, seniorId);
  const link = s.links.find((item) => item.id === linkId && item.seniorId === seniorId);
  if (senior?.role !== "senior" || senior.managed || !link) throw new Error("You cannot change this access.");
  link.seniorAccessGranted = granted;
  if (!granted) clearFamilySeniorAccess(s, link.familyId, seniorId);
}

function clearFamilySeniorAccess(s: State, familyId: string, seniorId: string) {
  for (const session of s.sessions ?? []) {
    if (session.userId === familyId && session.actingSeniorId === seniorId) delete session.actingSeniorId;
  }
}

/* ---------- Activities ---------- */

export function register(s: State, activityId: string, seniorId: string, via: "assistant" | "catalogue") {
  if (s.registrations.some((r) => r.activityId === activityId && r.seniorId === seniorId)) return;
  const a = activityById(s, activityId);
  if (!a || isPast(s, a.start) || seatsLeft(s, a) <= 0) throw new Error("This activity is unavailable for registration.");
  s.registrations.push({ id: nextId(s, "r"), activityId, seniorId, via });
  for (const relative of familyOf(s, seniorId)) {
    notify(s, relative.id, "seniorRegistered", { seniorId, activityId, date: a.start }, "/family");
  }
}

export function unregister(s: State, activityId: string, seniorId: string) {
  s.registrations = s.registrations.filter((r) => !(r.activityId === activityId && r.seniorId === seniorId));
}

/* ---------- Accompanied outings ---------- */

export interface NewMission {
  seniorId: string;
  bookedById: string;
  payerId: string;
  activityId: string | null;
  type: OutingType;
  note: string;
  start: string;
  durationMin: number;
  sector: SectorId;
  meetingPoint: string;
  accommodations?: Mission["accommodations"];
  via: "assistant" | "manual";
  autoAcceptVerifiedCompanion?: boolean;
}

/** Link to an outing, depending on who reads the notification. */
export function outingHref(s: State, missionId: string, userId: string) {
  const role = userById(s, userId)?.role;
  if (role === "family") return `/family/outings/${missionId}`;
  if (role === "companion") return `/companion/missions/${missionId}`;
  return `/senior/outings/${missionId}`;
}

/** The senior, the person who booked, the payer and every linked relative. */
function seniorSide(s: State, m: Mission) {
  return Array.from(new Set([m.seniorId, m.payerId, m.bookedById, ...familyOf(s, m.seniorId).map((u) => u.id)]));
}

/** Publishes an outing and puts the payment on hold (gift card first, then bank card). */
export function createMission(s: State, input: NewMission): string {
  const id = nextId(s, "m");
  const mission: Mission = {
    ...input,
    autoAcceptVerifiedCompanion:
      input.autoAcceptVerifiedCompanion ?? defaultAutoAcceptVerifiedCompanion(userById(s, input.bookedById)?.role),
    id,
    status: "open",
    createdAt: s.now,
  };
  s.missions.push(mission);

  const split = splitPayment(input.durationMin, giftMinutesLeft(s, input.seniorId));
  consumeGiftMinutes(s, input.seniorId, split.giftMinutes);
  s.payments.push({
    id: nextId(s, "p"),
    missionId: id,
    payerId: input.payerId,
    amountCents: split.totalCents,
    giftMinutes: split.giftMinutes,
    cardCents: split.cardCents,
    status: "authorized",
    createdAt: s.now,
  });

  for (const c of s.users.filter((u) => u.role === "companion")) {
    if (isCompatible(s, mission, c)) {
      notify(s, c.id, "newMission", { seniorId: input.seniorId, missionId: id, date: input.start }, `/companion/missions/${id}`);
    }
  }
  if (input.bookedById !== input.seniorId) {
    notify(s, input.seniorId, "bookedForYou", { actorId: input.bookedById, missionId: id, date: input.start }, `/senior/outings/${id}`);
  }
  for (const relative of familyOf(s, input.seniorId).filter((u) => u.id !== input.bookedById)) {
    notify(s, relative.id, "seniorBooked", { seniorId: input.seniorId, missionId: id, date: input.start }, `/family/outings/${id}`);
  }
  return id;
}

function consumeGiftMinutes(s: State, seniorId: string, minutes: number) {
  let left = minutes;
  for (const g of s.giftCards.filter((x) => x.seniorId === seniorId && x.minutesLeft > 0)) {
    if (left === 0) break;
    const used = Math.min(g.minutesLeft, left);
    g.minutesLeft -= used;
    left -= used;
  }
}

function restoreGiftMinutes(s: State, seniorId: string, minutes: number) {
  let left = minutes;
  for (const g of s.giftCards.filter((x) => x.seniorId === seniorId)) {
    if (left === 0) break;
    const back = Math.min(g.minutesTotal - g.minutesLeft, left);
    g.minutesLeft += back;
    left -= back;
  }
}

export function offerHelp(s: State, missionId: string, companionId: string) {
  const m = missionById(s, missionId);
  const companion = userById(s, companionId);
  if (!m || !companion || !isCompatible(s, m, companion)) return;
  const existing = s.offers.find((o) => o.missionId === missionId && o.companionId === companionId);
  if (existing?.status === "pending") return;
  const offer = existing ?? { id: nextId(s, "o"), missionId, companionId, status: "pending" as const, createdAt: s.now };
  offer.status = "pending";
  if (!existing) s.offers.push(offer);
  if (m.autoAcceptVerifiedCompanion && companion.companion?.verified === true) {
    acceptOffer(s, offer.id, true);
    return;
  }
  for (const uid of seniorSide(s, m)) {
    notify(s, uid, "offerReceived", { actorId: companionId, missionId, date: m.start }, outingHref(s, missionId, uid));
  }
}

export function withdrawOffer(s: State, missionId: string, companionId: string) {
  const o = s.offers.find((x) => x.missionId === missionId && x.companionId === companionId && x.status === "pending");
  if (o) o.status = "withdrawn";
}

export function acceptOffer(s: State, offerId: string, automatic = false) {
  const o = s.offers.find((x) => x.id === offerId);
  if (!o || o.status !== "pending") return;
  const m = missionById(s, o.missionId);
  if (!m || m.status !== "open") return;
  o.status = "accepted";
  m.status = "confirmed";
  for (const other of offersFor(s, m.id).filter((x) => x.id !== o.id && x.status === "pending")) {
    other.status = "declined";
    notify(s, other.companionId, "missionTaken", { missionId: m.id, date: m.start }, `/companion/missions/${m.id}`);
  }
  notify(s, o.companionId, "offerAccepted", { seniorId: m.seniorId, missionId: m.id, date: m.start }, `/companion/missions/${m.id}`);
  for (const uid of seniorSide(s, m).filter((id) => automatic || id !== m.seniorId)) {
    notify(
      s,
      uid,
      "outingConfirmed",
      { seniorId: m.seniorId, actorId: o.companionId, missionId: m.id, date: m.start },
      outingHref(s, m.id, uid),
    );
  }
}

export function declineOffer(s: State, offerId: string) {
  const o = s.offers.find((x) => x.id === offerId);
  if (!o || o.status !== "pending") return;
  o.status = "declined";
  const m = missionById(s, o.missionId);
  if (m) notify(s, o.companionId, "offerDeclined", { missionId: m.id, date: m.start }, `/companion/missions/${m.id}`);
}

function refundMission(s: State, m: Mission) {
  const payment = paymentFor(s, m.id);
  if (!payment || payment.status === "refunded") return;
  payment.status = "refunded";
  restoreGiftMinutes(s, m.seniorId, payment.giftMinutes);
}

export function cancelMission(s: State, missionId: string, reason: string, acceptLateCharge = true, now = s.now) {
  const m = missionById(s, missionId);
  if (!m || (m.status !== "open" && m.status !== "confirmed")) return;
  const charged = cancellationOutcome(m.start, now, "client") === "charged";
  if (charged && !acceptLateCharge) throw new Error("Late cancellation charge must be confirmed.");
  m.status = "cancelled";
  m.cancelReason = reason;
  m.lateCancel = charged;
  const p = paymentFor(s, missionId);
  if (!charged) refundMission(s, m);
  else if (p?.status === "authorized") p.status = "captured";
  for (const o of offersFor(s, missionId).filter((x) => x.status === "pending" || x.status === "accepted")) {
    notify(s, o.companionId, "missionCancelled", { missionId: m.id, date: m.start, reason }, `/companion/missions/${m.id}`);
    if (o.status === "pending") o.status = "declined";
  }
}

/** A confirmed companion cancels the outing and releases the client's payment. */
export function companionCancel(s: State, missionId: string, companionId: string, reason: string) {
  const m = missionById(s, missionId);
  const o = s.offers.find((x) => x.missionId === missionId && x.companionId === companionId && x.status === "accepted");
  if (!m || !o || m.status !== "confirmed") return;
  o.status = "withdrawn";
  m.status = "cancelled";
  m.cancelReason = reason;
  m.lateCancel = false;
  refundMission(s, m);
  for (const uid of seniorSide(s, m)) {
    notify(s, uid, "companionCancelled", { actorId: companionId, missionId: m.id, date: m.start, reason }, outingHref(s, m.id, uid));
  }
}

export function sendVisitReport(s: State, missionId: string, companionId: string, summary: string, shareReportWithSenior: boolean) {
  const m = missionById(s, missionId);
  const text = summary.trim();
  if (
    !m ||
    m.status !== "done" ||
    !s.offers.some((o) => o.missionId === missionId && o.companionId === companionId && o.status === "accepted")
  )
    throw new Error("Only the assigned companion can send the report after the outing.");
  if (!text || text.length > 300) throw new Error("Invalid visit report length.");
  if (m.visitReport) return;
  m.visitReport = { summary: text, shareReportWithSenior, sharedAt: s.now };
  const recipients = familyOf(s, m.seniorId).map((relative) => relative.id);
  if (shareReportWithSenior) recipients.push(m.seniorId);
  for (const userId of new Set(recipients)) {
    notify(s, userId, "visitReportReady", { missionId, seniorId: m.seniorId, date: m.start }, outingHref(s, missionId, userId));
  }
}

/** End of the outing: the payment is captured and the companion is paid. */
export function completeMission(s: State, missionId: string) {
  const m = missionById(s, missionId);
  if (!m || m.status !== "confirmed") return;
  m.status = "done";
  const p = paymentFor(s, missionId);
  if (p) p.status = "captured";
  const o = s.offers.find((x) => x.missionId === missionId && x.status === "accepted");
  if (o) notify(s, o.companionId, "companionPaid", { missionId: m.id }, "/companion/earnings");
  for (const uid of seniorSide(s, m).filter((id) => id !== m.seniorId)) {
    notify(s, uid, "missionDone", { missionId: m.id, date: m.start }, outingHref(s, m.id, uid));
  }
}

export function rateMission(s: State, missionId: string, rating: number, review: string) {
  const m = missionById(s, missionId);
  if (!m || m.status !== "done" || rating < 1 || rating > 5) return;
  m.rating = Math.round(rating);
  m.review = review;
  const o = s.offers.find((x) => x.missionId === missionId && x.status === "accepted");
  if (o) notify(s, o.companionId, "newReview", { missionId: m.id, rating: m.rating }, `/companion/missions/${m.id}`);
}

/* ---------- Assistant ---------- */

export function addChatMessage(s: State, seniorId: string, msg: Omit<ChatMessage, "id" | "createdAt">) {
  const list = (s.chats[seniorId] ??= []);
  list.push({ ...msg, id: nextId(s, "c"), createdAt: s.now });
}

export function clearChat(s: State, seniorId: string) {
  s.chats[seniorId] = [];
}

/* ---------- Profile and notifications ---------- */

export type ProfilePatch = Partial<Pick<User, "firstName" | "lastName" | "bio" | "sector" | "interests" | "availability">> & {
  companionSectors?: SectorId[];
};

export function updateProfile(s: State, userId: string, patch: ProfilePatch) {
  const u = userById(s, userId);
  if (!u) return;
  const { companionSectors, ...rest } = patch;
  Object.assign(u, rest);
  if (companionSectors && u.companion) u.companion.sectors = companionSectors;
}

export function updateSeniorHealth(
  s: State,
  actor: User | undefined,
  seniorId: string,
  { restrictions, shareWithCompanion }: { restrictions?: string; shareWithCompanion?: boolean },
  delegated: boolean,
) {
  const senior = userById(s, seniorId);
  if (senior?.role !== "senior" || !canSetSeniorHealthSharing(s, actor, seniorId, delegated)) {
    throw new Error("You cannot change these health settings.");
  }
  if (restrictions !== undefined) {
    if (actor?.id !== seniorId || !canAccessSeniorHealth(actor, delegated)) throw new Error("You cannot change these health restrictions.");
    if (restrictions) senior.healthRestrictions = restrictions;
    else delete senior.healthRestrictions;
  }
  if (shareWithCompanion !== undefined) senior.shareHealthWithCompanion = shareWithCompanion;
}

export function recordJoyMood(s: State, actor: User | undefined, id: string, mood: JoyMood, delegated: boolean) {
  if (!canRecordJoyMood(actor, delegated)) throw new Error("This check-in requires the senior's own account.");

  const checkIn = s.moodCheckIns.find((entry) => entry.seniorId === actor.id && entry.id === id);
  if (checkIn?.mood === mood) return;
  if (checkIn) checkIn.mood = mood;
  else s.moodCheckIns.push({ id, seniorId: actor.id, mood, createdAt: s.now });
  if (mood !== "low") return;

  const { date, throughDate } = weekRange(s.now);
  const inWeek = (timestamp: string) => {
    const day = timestamp.slice(0, 10);
    return day >= date && day <= throughDate;
  };
  if (checkIn && !inWeek(checkIn.createdAt)) return;
  const lowCount = s.moodCheckIns.filter((entry) => entry.seniorId === actor.id && entry.mood === "low" && inWeek(entry.createdAt)).length;
  const alreadyNotified = s.notifications.some(
    (notice) => notice.type === "lowMoodCheckIns" && notice.params.seniorId === actor.id && inWeek(notice.createdAt),
  );
  if (lowCount < 2 || alreadyNotified) return;

  for (const relative of familyOf(s, actor.id)) {
    notify(s, relative.id, "lowMoodCheckIns", { seniorId: actor.id }, `/family/relatives/${actor.id}`);
  }
}

export function markAllRead(s: State, userId: string) {
  for (const n of s.notifications.filter((x) => x.userId === userId)) n.read = true;
}

export function markRead(s: State, id: string) {
  const n = s.notifications.find((x) => x.id === id);
  if (n) n.read = true;
}
