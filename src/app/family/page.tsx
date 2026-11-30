"use client";

import Link from "next/link";
import { FamilySetup } from "@/components/FamilyLinks";
import { Icon } from "@/components/Icon";
import { SeniorAccountEntry } from "@/components/SeniorAccountEntry";
import { PageHead, Person } from "@/components/ui";
import { useI18n } from "@/i18n";
import { isolationStatus, linksOfFamily, userById } from "@/lib/selectors";
import { useStore } from "@/lib/store";

export default function FamilyHome() {
  const { state, me } = useStore();
  const { t, f } = useI18n();
  if (!me) return null;
  const links = linksOfFamily(state, me.id);

  return (
    <div className="stack-lg mobile-role-home family-dashboard">
      <PageHead title={t.family.hello(me.firstName)} lead={links.length ? undefined : t.family.lead} />
      {links.length ? (
        <section className="stack" aria-labelledby="family-loved-ones">
          <div className="row-between">
            <h2 id="family-loved-ones">{t.family.linkedSeniors}</h2>
            <Link className="link-btn family-back" href="/family/profile/family">
              <Icon name="plus" size={18} /> {t.family.addLovedOne}
            </Link>
          </div>
          <div className="family-card-grid">
            {links.map((link) => {
              const senior = userById(state, link.seniorId);
              if (!senior) return null;
              const { daysSince, next } = isolationStatus(state, senior.id);
              return (
                <article key={senior.id} className="card card-link family-summary">
                  <Person user={senior} size={56} subtitle={t.family.yourRelation(t.relations[link.relation])} />
                  <dl className="stats">
                    <div className="stat">
                      <dt className="stat-label">{t.family.lastOuting}</dt>
                      <dd className="stat-value">{daysSince === null ? t.family.never : t.family.daysAgo(daysSince)}</dd>
                    </div>
                    <div className="stat">
                      <dt className="stat-label">{t.family.nextOuting}</dt>
                      <dd className="stat-value">{next ? f.date(next.date) : t.family.noNext}</dd>
                    </div>
                  </dl>
                  <SeniorAccountEntry senior={senior} onCard />
                </article>
              );
            })}
          </div>
        </section>
      ) : (
        <FamilySetup family={me} />
      )}
    </div>
  );
}
