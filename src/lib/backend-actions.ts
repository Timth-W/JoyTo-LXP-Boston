import { z } from "zod";
import {
  acceptOffer,
  addManagedSenior,
  cancelMission,
  completeMission,
  companionCancel,
  createMission,
  createSeniorAccessInvite,
  declineOffer,
  linkByCode,
  login,
  loginAsDemo,
  logout,
  markAllRead,
  markRead,
  offerHelp,
  rateMission,
  recordJoyMood,
  sendVisitReport,
  register,
  regenerateInviteCode,
  setFamilySeniorAccess,
  signUp,
  unregister,
  unlinkFamily,
  updateProfile,
  updateSeniorHealth,
  withdrawOffer,
} from "./actions";
import {
  CATEGORY_IDS,
  DAY_KEYS,
  HEALTH_RESTRICTIONS_MAX_LENGTH,
  OUTING_ACCOMMODATIONS_MAX_LENGTH,
  RELATION_IDS,
  SECTOR_IDS,
} from "./constants";
import { createSeed } from "./seed";
import type { BackendMutationAction, BackendMutationPayloads } from "./backend-contract";
import type { Category, Relation, SectorId, Slot, State } from "./types";
import { acceptedOffer, canManageSenior, isLinked, missionById, payersFor, userById } from "./selectors";

const sector = z.custom<SectorId>((value) => SECTOR_IDS.some((id) => id === value));
const managedSenior = z
  .object({
    firstName: z.string().trim().min(1).max(100),
    lastName: z.string().trim().min(1).max(100),
    sector,
    relation: z.custom<Relation>((value) => RELATION_IDS.some((id) => id === value)),
  })
  .strict();
const profilePatch = z
  .object({
    firstName: z.string().trim().min(1).optional(),
    lastName: z.string().trim().min(1).optional(),
    bio: z.union([z.string(), z.object({ en: z.string(), fr: z.string() })]).optional(),
    sector: sector.optional(),
    interests: z.array(z.custom<Category>((value) => CATEGORY_IDS.some((id) => id === value))).optional(),
    availability: z.array(z.custom<Slot>((value) => DAY_KEYS.some((day) => value === `${day}-am` || value === `${day}-pm`))).optional(),
    companionSectors: z.array(sector).optional(),
  })
  .strict();
const missionAccommodations = z
  .object({
    notes: z.string().trim().max(OUTING_ACCOMMODATIONS_MAX_LENGTH),
    shareWithCompanion: z.boolean(),
  })
  .strict()
  .optional();

const ACTIONS: Record<BackendMutationAction, true> = {
  login: true,
  signup: true,
  "login-as-demo": true,
  logout: true,
  "reset-demo": true,
  "link-by-code": true,
  "add-managed-senior": true,
  "unlink-family": true,
  "regenerate-invite-code": true,
  "set-family-senior-access": true,
  "create-senior-access-invite": true,
  "enter-senior-account": true,
  "leave-senior-account": true,
  register: true,
  unregister: true,
  "create-mission": true,
  "offer-help": true,
  "withdraw-offer": true,
  "accept-offer": true,
  "decline-offer": true,
  "cancel-mission": true,
  "companion-cancel": true,
  "complete-mission": true,
  "send-visit-report": true,
  "rate-mission": true,
  "update-profile": true,
  "update-senior-health": true,
  "record-joy-mood": true,
  "mark-all-read": true,
  "mark-read": true,
};

export function isBackendMutationAction(action: string): action is BackendMutationAction {
  return Object.hasOwn(ACTIONS, action);
}

function text(value: unknown): string {
  return typeof value === "string" ? value : "";
}

export function applyBackendAction(
  state: State,
  action: BackendMutationAction,
  input: Record<string, unknown>,
  actorId?: string,
  now = state.now,
  delegated = false,
): unknown {
  const missionId = text(input.missionId);
  const actor = userById(state, actorId);
  switch (action) {
    case "login":
      return login(state, text(input.email), text(input.passwordHash));
    case "signup":
      return signUp(state, input as unknown as BackendMutationPayloads["signup"]);
    case "login-as-demo":
      return loginAsDemo(state, text(input.userId));
    case "logout":
      return logout(state);
    case "reset-demo": {
      if (!actor?.demo) throw new Error("You cannot reset the demo.");
      const currentUserId = state.currentUserId;
      const now = state.now;
      Object.assign(state, createSeed(), { currentUserId, now });
      return;
    }
    case "link-by-code": {
      if (actor?.role !== "family" || actor.id !== input.familyId) throw new Error("You cannot link this account.");
      return linkByCode(state, actor.id, text(input.code), text(input.relation) as BackendMutationPayloads["link-by-code"]["relation"]);
    }
    case "add-managed-senior": {
      if (actor?.role !== "family") throw new Error("Only a family account can add a loved one.");
      return addManagedSenior(state, actor.id, managedSenior.parse(input));
    }
    case "unlink-family":
      if (!actorId || actorId !== input.byUserId) throw new Error("You cannot unlink this account.");
      return unlinkFamily(state, text(input.linkId), text(input.byUserId));
    case "regenerate-invite-code":
      if (!actorId || actorId !== input.seniorId) throw new Error("You cannot change this invitation code.");
      return regenerateInviteCode(state, text(input.seniorId));
    case "set-family-senior-access":
      if (!actorId || typeof input.granted !== "boolean") throw new Error("You cannot change this access.");
      return setFamilySeniorAccess(state, actorId, text(input.linkId), input.granted);
    case "create-senior-access-invite":
      if (!actorId) throw new Error("You cannot create this invitation.");
      return createSeniorAccessInvite(state, actorId);
    case "enter-senior-account":
    case "leave-senior-account":
      throw new Error("Account switching requires a browser session.");
    case "register":
    case "unregister": {
      const seniorId = text(input.seniorId);
      if (!actor || (actor.role === "senior" ? actor.id !== seniorId : actor.role !== "family" || !isLinked(state, seniorId, actor.id))) {
        throw new Error("You cannot change this registration.");
      }
      const activityId = text(input.activityId);
      return action === "register"
        ? register(state, activityId, seniorId, text(input.via) === "assistant" ? "assistant" : "catalogue")
        : unregister(state, activityId, seniorId);
    }
    case "create-mission": {
      const request = input as unknown as BackendMutationPayloads["create-mission"];
      if (!actorId || actorId !== request.bookedById || (actorId !== request.seniorId && !isLinked(state, request.seniorId, actorId))) {
        throw new Error("You cannot create this request.");
      }
      if (!payersFor(state, request.seniorId).some((payer) => payer.id === request.payerId)) {
        throw new Error("This payer is unavailable for the outing.");
      }
      const accommodations = missionAccommodations.parse(input.accommodations);
      return createMission(state, {
        seniorId: request.seniorId,
        bookedById: actorId,
        payerId: request.payerId,
        activityId: request.activityId,
        type: request.type,
        note: request.note,
        start: request.start,
        durationMin: request.durationMin,
        sector: request.sector,
        meetingPoint: request.meetingPoint,
        ...(accommodations?.notes ? { accommodations } : {}),
        via: request.via,
        autoAcceptVerifiedCompanion: typeof input.autoAcceptVerifiedCompanion === "boolean" ? input.autoAcceptVerifiedCompanion : undefined,
      });
    }
    case "offer-help":
      if (actor?.role !== "companion" || actor.id !== input.companionId) throw new Error("You cannot make this offer.");
      return offerHelp(state, missionId, text(input.companionId));
    case "withdraw-offer":
      if (!actorId || actorId !== input.companionId) throw new Error("You cannot withdraw this offer.");
      return withdrawOffer(state, missionId, actorId);
    case "accept-offer":
    case "decline-offer": {
      const offerId = text(input.offerId);
      const offer = state.offers.find((item) => item.id === offerId);
      const m = offer && missionById(state, offer.missionId);
      if (!m || !actorId || (actorId !== m.seniorId && !isLinked(state, m.seniorId, actorId))) {
        throw new Error("You cannot decide on this offer.");
      }
      return action === "accept-offer" ? acceptOffer(state, offerId) : declineOffer(state, offerId);
    }
    case "cancel-mission": {
      const m = missionById(state, missionId);
      if (!m || !actorId || ![m.seniorId, m.payerId, m.bookedById].includes(actorId)) throw new Error("You cannot cancel this outing.");
      return cancelMission(state, missionId, text(input.reason), input.acceptLateCharge === true, now);
    }
    case "companion-cancel":
      if (!actorId || actorId !== input.companionId) throw new Error("You cannot cancel this outing.");
      return companionCancel(state, missionId, actorId, text(input.reason));
    case "complete-mission": {
      const m = missionById(state, missionId);
      if (!m || !actorId || ![m.seniorId, m.payerId, m.bookedById, acceptedOffer(state, missionId)?.companionId].includes(actorId)) {
        throw new Error("You cannot complete this outing.");
      }
      return completeMission(state, missionId);
    }
    case "send-visit-report":
      if (actor?.role !== "companion") throw new Error("You cannot send this report.");
      return sendVisitReport(state, missionId, actor.id, text(input.summary), input.shareReportWithSenior === true);
    case "rate-mission": {
      const mission = missionById(state, missionId);
      if (!mission || (actor?.id !== mission.seniorId && !canManageSenior(state, actor, mission.seniorId))) {
        throw new Error("You cannot review this outing.");
      }
      return rateMission(state, missionId, Number(input.rating), text(input.review));
    }
    case "update-profile": {
      const userId = text(input.userId);
      if (!actor || (actor.id !== userId && !canManageSenior(state, actor, userId))) throw new Error("You cannot change this profile.");
      return updateProfile(state, userId, profilePatch.parse(input.patch));
    }
    case "update-senior-health": {
      const patch = z
        .object({
          seniorId: z.string().min(1).optional(),
          restrictions: z.string().trim().max(HEALTH_RESTRICTIONS_MAX_LENGTH).optional(),
          shareWithCompanion: z.boolean().optional(),
        })
        .refine(({ restrictions, shareWithCompanion }) => restrictions !== undefined || shareWithCompanion !== undefined)
        .parse(input);
      return updateSeniorHealth(state, actor, patch.seniorId ?? actor?.id ?? "", patch, delegated);
    }
    case "record-joy-mood": {
      const { checkInId, mood } = z
        .object({ checkInId: z.string().regex(/^[0-9a-f]{32}$/), mood: z.enum(["good", "okay", "low"]) })
        .parse(input);
      return recordJoyMood(state, actor, checkInId, mood, delegated);
    }
    case "mark-all-read":
      if (!actor || actor.id !== input.userId) throw new Error("You cannot change these notifications.");
      return markAllRead(state, actor.id);
    case "mark-read": {
      const id = text(input.id);
      if (!actor || !state.notifications.some((notice) => notice.id === id && notice.userId === actor.id)) return;
      return markRead(state, id);
    }
  }
}
