"use client";

import { useState } from "react";
import { useI18n } from "@/i18n";
import { isPast, isRegistered, seatsLeft } from "@/lib/selectors";
import { useStore } from "@/lib/store";
import type { Activity, User } from "@/lib/types";
import { Icon } from "./Icon";
import { ConfirmAction } from "./MobileUI";
import { useToast } from "./ui";

export function ActivityRegistration({
  activity,
  viewer,
  via = "catalogue",
  detail = false,
  onBehalf = false,
}: {
  activity: Activity;
  viewer?: User;
  via?: "assistant" | "catalogue";
  detail?: boolean;
  onBehalf?: boolean;
}) {
  const { state, mutate } = useStore();
  const { t, f } = useI18n();
  const [toast, showToast] = useToast();
  const [action, setAction] = useState<"register" | "unregister" | null>(null);
  const [pending, setPending] = useState(false);
  const past = isPast(state, activity.start);
  const left = seatsLeft(state, activity);
  const mine = viewer && isRegistered(state, activity.id, viewer.id);

  async function submit() {
    if (!viewer || !action || pending) return;
    setPending(true);
    setAction(null);
    try {
      const payload = { activityId: activity.id, seniorId: viewer.id };
      if (action === "register") await mutate("register", { ...payload, via });
      else {
        await mutate("unregister", payload);
        showToast(onBehalf ? t.family.activityCancelled(viewer.firstName) : t.mobile.leftActivity);
      }
    } catch {
      // The shared backend notice explains failed requests.
    } finally {
      setPending(false);
    }
  }

  return (
    <div className={detail ? "activity-registration" : "card-actions activity-card-registration"} aria-busy={pending}>
      {viewer?.role === "senior" &&
        (past ? (
          <span className="badge">{t.activity.past}</span>
        ) : mine ? (
          <>
            <span className="badge badge-ok">
              <Icon name="check" size={17} /> {onBehalf ? t.family.activityRegistered(viewer.firstName) : t.activity.registered}
            </span>
            <button type="button" className="btn btn-ghost btn-sm" disabled={pending} onClick={() => setAction("unregister")}>
              {onBehalf ? t.family.cancelActivity : t.activity.unregister}
            </button>
          </>
        ) : left > 0 ? (
          <button
            type="button"
            className={detail ? "btn btn-block-mobile" : "btn btn-sm"}
            disabled={pending}
            onClick={() => setAction("register")}
          >
            <Icon name="check" /> {onBehalf ? t.family.registerActivity(viewer.firstName) : t.activity.imIn}
          </button>
        ) : (
          <span className="badge badge-danger">{t.activity.full}</span>
        ))}
      {!past && (detail || !mine) ? <span className="muted small">{t.activity.seatsLeft(left)}</span> : null}
      {action && viewer ? (
        <ConfirmAction
          title={
            action === "register"
              ? onBehalf
                ? t.family.registerActivity(viewer.firstName)
                : t.mobile.joinTitle
              : onBehalf
                ? t.family.cancelActivity
                : t.mobile.leaveTitle
          }
          onCancel={() => setAction(null)}
          onConfirm={() => void submit()}
        >
          <strong>{f.text(activity.title)}</strong>
          <p>
            {f.date(activity.start)} · {f.text(activity.place)}
          </p>
          {action === "register" ? <p>{f.activityFee(activity.priceCents)}</p> : null}
        </ConfirmAction>
      ) : null}
      {toast}
    </div>
  );
}
