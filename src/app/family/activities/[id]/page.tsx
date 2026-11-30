"use client";

import { useParams, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { ActivityDetail } from "@/components/ActivityDetail";
import { BackLink, Empty, Loading } from "@/components/ui";
import { useI18n } from "@/i18n";
import { useActiveSenior } from "@/lib/useActiveSenior";

function FamilyActivity() {
  const { id } = useParams<{ id: string }>();
  const requestedSeniorId = useSearchParams().get("senior");
  const { senior } = useActiveSenior(requestedSeniorId);
  const { t } = useI18n();
  if (!senior || (requestedSeniorId && senior.id !== requestedSeniorId)) {
    return (
      <Empty icon="alert" action={<BackLink href="/family/activities" />}>
        {t.common.notFound}
      </Empty>
    );
  }
  return <ActivityDetail id={id} senior={senior} family backHref={`/family/activities?senior=${encodeURIComponent(senior.id)}`} />;
}

export default function FamilyActivityPage() {
  return (
    <Suspense fallback={<Loading />}>
      <FamilyActivity />
    </Suspense>
  );
}
