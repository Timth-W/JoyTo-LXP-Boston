"use client";

import Link from "next/link";
import { useState } from "react";
import { Icon } from "@/components/Icon";
import { OutingList } from "@/components/OutingList";
import { Empty, PageHead, useToast } from "@/components/ui";
import { useI18n } from "@/i18n";
import { PRICING } from "@/lib/constants";
import { giftMinutesLeft, isolationStatus, pastOutings, upcomingOutings } from "@/lib/selectors";
import { useStore } from "@/lib/store";
import type { User } from "@/lib/types";

export function FamilySeniorOutings({ family, senior }: { family: User; senior: User }) {
  const { state, mutate } = useStore();
  const { t, f } = useI18n();
  const [toast, showToast] = useToast();
  const [buyingGift, setBuyingGift] = useState(false);
  const iso = isolationStatus(state, senior.id);
  const upcoming = upcomingOutings(state, senior.id);
  const past = pastOutings(state, senior.id);
  const gift = giftMinutesLeft(state, senior.id);
  const bookingHref = `/family/book?senior=${encodeURIComponent(senior.id)}`;
  const activitiesHref = `/family/activities?senior=${encodeURIComponent(senior.id)}`;
  const activityHref = (id: string) => `/family/activities/${id}?senior=${encodeURIComponent(senior.id)}`;

  async function buyGiftCard() {
    if (buyingGift) return;
    setBuyingGift(true);
    try {
      await mutate("buy-gift-card", { buyerId: family.id, seniorId: senior.id });
      showToast(senior.managed ? t.family.managedGiftDone : t.family.giftDone);
    } catch {
      // The shared backend notice explains the failed request.
    } finally {
      setBuyingGift(false);
    }
  }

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

        <section className="card card-sage family-gift" aria-labelledby="family-gift-title" aria-busy={buyingGift}>
          <h2 id="family-gift-title" className="row">
            <Icon name="gift" /> {t.family.giftTitle}
          </h2>
          <p className="small">{t.family.giftBalance(f.hours(gift))}</p>
          <button type="button" className="btn btn-secondary btn-sm" disabled={buyingGift} onClick={() => void buyGiftCard()}>
            {t.family.giftBuy} · {f.money(PRICING.giftCard.priceCents)}
          </button>
        </section>
      </div>
      {toast}
    </div>
  );
}
