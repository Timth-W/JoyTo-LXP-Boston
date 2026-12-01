import type { AuthError, ManagedSeniorInput, NewMission, ProfilePatch, SignUpInput } from "./actions";
import type { JoyMood, Relation } from "./types";

export interface BackendMutationPayloads {
  login: { email: string; passwordHash: string };
  signup: SignUpInput;
  "login-as-demo": { userId: string };
  logout: Record<string, never>;
  "reset-demo": Record<string, never>;
  "link-by-code": { familyId: string; code: string; relation: Relation };
  "add-managed-senior": ManagedSeniorInput;
  "unlink-family": { linkId: string; byUserId: string };
  "regenerate-invite-code": { seniorId: string };
  "set-family-senior-access": { linkId: string; granted: boolean };
  "create-senior-access-invite": Record<string, never>;
  "enter-senior-account": { seniorId: string; accessCode?: string };
  "leave-senior-account": Record<string, never>;
  register: { activityId: string; seniorId: string; via: "assistant" | "catalogue" };
  unregister: { activityId: string; seniorId: string };
  "create-mission": NewMission;
  "offer-help": { missionId: string; companionId: string };
  "withdraw-offer": { missionId: string; companionId: string };
  "accept-offer": { offerId: string };
  "decline-offer": { offerId: string };
  "cancel-mission": { missionId: string; reason: string; acceptLateCharge: boolean };
  "companion-cancel": { missionId: string; companionId: string; reason: string };
  "complete-mission": { missionId: string };
  "send-visit-report": { missionId: string; summary: string; shareReportWithSenior: boolean };
  "rate-mission": { missionId: string; rating: number; review: string };
  "update-profile": { userId: string; patch: ProfilePatch };
  "update-senior-health":
    | { seniorId?: string; restrictions: string; shareWithCompanion?: boolean }
    | { seniorId: string; shareWithCompanion: boolean };
  "record-joy-mood": { checkInId: string; mood: JoyMood };
  "mark-all-read": { userId: string };
  "mark-read": { id: string };
}

export type BackendMutationAction = keyof BackendMutationPayloads;

export type SeniorAccountEntryResult = "entered" | "accessRequired" | "invalidCode";

export type BackendMutationResult<Action extends BackendMutationAction> = Action extends "enter-senior-account"
  ? SeniorAccountEntryResult
  : Action extends "login"
    ? ReturnType<typeof import("./actions").login>
    : Action extends "signup"
      ? ReturnType<typeof import("./actions").signUp>
      : Action extends "create-mission" | "create-senior-access-invite"
        ? string
        : Action extends "link-by-code"
          ? AuthError | { seniorId: string }
          : Action extends "add-managed-senior"
            ? { seniorId: string }
            : void;
