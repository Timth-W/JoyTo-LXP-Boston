"use client";

import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { ActivityCatalogue } from "@/components/ActivityCatalogue";
import { SeniorSwitcher } from "@/components/SeniorSwitcher";
import { BackLink, Empty, Loading } from "@/components/ui";
import { useI18n } from "@/i18n";
import { useActiveSenior } from "@/lib/useActiveSenior";

function FamilyActivities() {
  const { t } = useI18n();
  const { seniors, senior, choose } = useActiveSenior(useSearchParams().get("senior"));

  return (
    <div className="stack-lg">
      <BackLink href={senior ? `/family/relatives/${senior.id}/outings` : "/family"} />
      {senior ? (
        <>
          <SeniorSwitcher seniors={seniors} value={senior.id} onChange={choose} />
          <ActivityCatalogue senior={senior} activityHref={(id) => `/family/activities/${id}?senior=${encodeURIComponent(senior.id)}`} />
        </>
      ) : (
        <Empty icon="users">{t.family.noLinked}</Empty>
      )}
    </div>
  );
}

export default function FamilyActivitiesPage() {
  return (
    <Suspense fallback={<Loading />}>
      <FamilyActivities />
    </Suspense>
  );
}
