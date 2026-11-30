import { NextResponse, type NextRequest } from "next/server";
import { appStateStore, stateSummary } from "../../../lib/backend";
import { applyBackendAction, isBackendMutationAction } from "../../../lib/backend-actions";
import {
  backendView,
  createSession,
  enterSeniorAccount,
  leaveSeniorAccount,
  removeSession,
  SESSION_COOKIE,
  SESSION_SECONDS,
  sessionIdentity,
} from "../../../lib/backend-session";
import { toLocalIso } from "../../../lib/format";
import { canAccessSeniorHealth, currentUser } from "../../../lib/selectors";
import type { State } from "../../../lib/types";

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

export async function GET(request: NextRequest) {
  const state = await appStateStore.load();
  state.now = toLocalIso(new Date());
  const view = backendView(state, request.cookies.get(SESSION_COOKIE)?.value);
  return respond(view);
}

function respond(state: State, result?: unknown) {
  return NextResponse.json(
    { ok: true, summary: stateSummary(state), state, result },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}

export async function POST(request: NextRequest) {
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const action = String(body.action ?? "");
  if (!isBackendMutationAction(action)) return NextResponse.json({ ok: false, error: "Unknown action" }, { status: 400 });

  const token = request.cookies.get(SESSION_COOKIE)?.value;
  const input = record(body.payload);
  try {
    const transaction = await appStateStore.transact((state) => {
      const now = new Date();
      state.now = toLocalIso(now);
      const { actor, delegated } = sessionIdentity(state, token);
      if (action === "leave-senior-account") return { result: undefined, nextToken: leaveSeniorAccount(state, token) };
      const authenticating = action === "login" || action === "signup" || action === "login-as-demo";
      if (!authenticating && typeof body.actorId === "string" && body.actorId !== actor?.id) throw new Error("The active account changed.");
      if (action === "enter-senior-account") return enterSeniorAccount(state, token, input.seniorId, input.accessCode);
      if (action === "update-senior-health" && !canAccessSeniorHealth(actor, delegated)) {
        throw new Error("You cannot change these health restrictions.");
      }
      if (
        delegated &&
        ["set-family-senior-access", "create-senior-access-invite", "unlink-family", "regenerate-invite-code", "reset-demo"].includes(
          action,
        )
      ) {
        throw new Error("This action requires the senior to sign in directly.");
      }
      const result = applyBackendAction(state, action, input, actor?.id, now.toISOString());
      if (action === "logout") removeSession(state, token);

      const loggedIn = (action === "login" || action === "signup") && record(result).ok === true;
      const loggedInAsDemo = action === "login-as-demo" && state.users.some((user) => user.id === input.userId && user.demo);
      const nextToken = (loggedIn || loggedInAsDemo) && state.currentUserId ? createSession(state, state.currentUserId, token) : undefined;
      return { result, nextToken };
    });
    const { result, nextToken } = transaction.result;
    const view = backendView(transaction.state, action === "logout" ? undefined : (nextToken ?? token));
    const safeResult = action === "login" && record(result).ok === true ? { ok: true, user: currentUser(view) } : result;
    const response = respond(view, safeResult);
    if (nextToken || action === "logout") {
      response.cookies.set(SESSION_COOKIE, nextToken ?? "", {
        httpOnly: true,
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
        path: "/",
        maxAge: nextToken ? SESSION_SECONDS : 0,
      });
    }
    return response;
  } catch (error) {
    return NextResponse.json(
      {
        ok: false,
        error: error instanceof Error ? error.message : "Unknown server error",
      },
      { status: 500 },
    );
  }
}

export type BackendStateEnvelope = {
  ok: boolean;
  state?: State;
  summary?: ReturnType<typeof stateSummary>;
  result?: unknown;
  error?: string;
};
