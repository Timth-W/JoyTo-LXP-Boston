"use client";

import Link from "next/link";
import { Icon } from "@/components/Icon";
import { JoyToPlusCard } from "@/components/JoyToPlusCard";
import { OutingList } from "@/components/OutingList";
import { Empty, PageHead } from "@/components/ui";
import { useI18n } from "@/i18n";
import { isolationStatus, pastOutings, upcomingOutings } from "@/lib/selectors";
import { useStore } from "@/lib/store";
import type { User } from "@/lib/types";

export function FamilySeniorOutings({ senior }: { senior: User }) {
  const { state } = useStore();
  const { t } = useI18n();
  const iso = isolationStatus(state, senior.id);
  const upcoming = upcomingOutings(state, senior.id);
  const past = pastOutings(state, senior.id);
  const bookingHref = `/family/book?senior=${encodeURIComponent(senior.id)}`;
  const activitiesHref = `/family/activities?senior=${encodeURIComponent(senior.id)}`;
  const activityHref = (id: string) => `/family/activities/${id}?senior=${encodeURIComponent(senior.id)}`;

  return (
    <div className="stack-lg mobile-role-home family-dashboard">
      <PageHead
        title={t.family.manageOutings}
        action={
          <div className="row" style={{ flexWrap: "wrap" }}>
            <Link href={activitiesHref} className="btn btn-secondary">
              <Icon name="leaf" /> {t.family.browseActivities}
            </Link>
            <Link href={bookingHref} className="btn family-book-action">
              <Icon name="plus" /> {t.family.book}
            </Link>
          </div>
        }
      />

      {iso.alert ? (
        <div className="notice notice-warn" role="status">
          <Icon name="alert" />
          <div className="stack-sm">
            <strong>{t.family.alertTitle(senior.firstName)}</strong>
            <span>{t.family.alertText}</span>
            <Link href={bookingHref} className="btn btn-sm" style={{ alignSelf: "flex-start" }}>
              {t.family.bookFor(senior.firstName)}
            </Link>
          </div>
        </div>
      ) : null}

      <div className="split family-dashboard-content">
        <section className="stack family-upcoming" aria-labelledby="family-upcoming-title">
          <h2 id="family-upcoming-title">{t.family.upcomingFor(senior.firstName)}</h2>
          {upcoming.length ? (
            <OutingList items={upcoming} outingBase="/family/outings" activityHref={activityHref} />
          ) : (
            <Empty
              icon="calendar"
              action={
                <Link href={bookingHref} className="btn btn-sm">
                  {t.family.book}
                </Link>
              }
            >
              {t.family.noNext}
            </Empty>
          )}
          {past.length ? (
            <details>
              <summary className="link-btn">{t.family.pastOutings}</summary>
              <OutingList items={past} outingBase="/family/outings" activityHref={activityHref} />
            </details>
          ) : null}
        </section>

        <JoyToPlusCard />
      </div>
    </div>
  );
}
