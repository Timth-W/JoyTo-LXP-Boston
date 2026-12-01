"use client";

import { useI18n } from "@/i18n";
import type { User } from "@/lib/types";
import { Icon } from "./Icon";
import { Badge } from "./ui";

export function CompanionVerification({ user }: { user: User }) {
  const { t } = useI18n();
  if (user.role !== "companion" || !user.companion) return null;
  const verified = user.companion.verified === true;

  return (
    <div className="row">
      <Badge tone={verified ? "ok" : "neutral"} plain>
        {verified ? <Icon name="shield" size={16} /> : null}
        {verified ? t.common.verified : t.common.unverified}
      </Badge>
      {verified ? <span className="muted small">{t.companion.verificationDemo}</span> : null}
    </div>
  );
}
