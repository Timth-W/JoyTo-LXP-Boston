"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { BookingForm } from "@/components/BookingForm";
import { SeniorSwitcher } from "@/components/SeniorSwitcher";
import { BackLink, Empty, Loading, PageHead } from "@/components/ui";
import { useI18n } from "@/i18n";
import { addMinutes } from "@/lib/format";
import { activityById, isActivityPast } from "@/lib/selectors";
import { useActiveSenior } from "@/lib/useActiveSenior";
import { useStore } from "@/lib/store";

export default function FamilyBookPage() {
  return (
    <Suspense fallback={<Loading />}>
      <FamilyBooking />
    </Suspense>
  );
}

function FamilyBooking() {
  const { state, me } = useStore();
  const { t } = useI18n();
  const router = useRouter();
  const params = useSearchParams();
  const requestedSeniorId = params.get("senior");
  const { seniors, senior, choose } = useActiveSenior(requestedSeniorId);
  if (!me) return null;
  const activity = activityById(state, params.get("activity"));
  const initial =
    activity && !isActivityPast(activity.start)
      ? { activityId: activity.id, start: addMinutes(activity.start, -15), durationMin: 150 }
      : undefined;

  return (
    <div className="stack-lg">
      <BackLink href={senior ? `/family/relatives/${senior.id}/outings` : "/family"} />
      <PageHead
        title={senior ? t.family.bookFor(senior.firstName) : t.family.book}
        lead={senior?.managed ? t.family.managedBookLead : t.family.bookLead}
      />
      {senior ? (
        <>
          <SeniorSwitcher seniors={seniors} value={senior.id} onChange={choose} />
          <BookingForm
            key={`${senior.id}:${initial?.activityId ?? ""}`}
            senior={senior}
            booker={me}
            payers={[me]}
            initial={initial}
            via="manual"
            onBooked={(id) => router.push(`/family/outings/${id}`)}
          />
        </>
      ) : (
        <Empty
          icon="link"
          action={
            <Link href="/family" className="btn btn-sm">
              {t.family.addLovedOne}
            </Link>
          }
        >
          {t.family.noLinked}
        </Empty>
      )}
    </div>
  );
}
