"use client";

import { useParams } from "next/navigation";
import { FamilySeniorOutings } from "@/components/FamilySeniorOutings";
import { Icon } from "@/components/Icon";
import { ProfileForm } from "@/components/ProfileForm";
import { isProfileDetailsSection, ProfileDashboard, useProfileSections, type ProfileDetailsSection } from "@/components/ProfileSections";
import { SeniorAccountEntry } from "@/components/SeniorAccountEntry";
import { SeniorHealthForm } from "@/components/SeniorHealthForm";
import { BackLink, Empty, Interests, PageHead } from "@/components/ui";
import { useI18n } from "@/i18n";
import { canManageSenior, isLinked, userById } from "@/lib/selectors";
import { useStore } from "@/lib/store";
import type { DayKey, Moment, User } from "@/lib/types";

export default function FamilySeniorPage() {
  const { id, section = [] } = useParams<{ id: string; section?: string[] }>();
  const { state, me } = useStore();
  const { t } = useI18n();
  const senior = userById(state, id);
  const sections = useProfileSections(senior);
  if (!me || senior?.role !== "senior" || !isLinked(state, id, me.id)) {
    return (
      <Empty icon="alert" action={<BackLink href="/family" />}>
        {t.common.notFound}
      </Empty>
    );
  }

  const base = `/family/relatives/${senior.id}`;
  const canEdit = canManageSenior(state, me, id);
  const [current] = section;
  const item = sections.find(({ id }) => id === current);
  if (section.length > 1 || (current && current !== "outings" && current !== "health" && !isProfileDetailsSection(current))) {
    return (
      <Empty icon="alert" action={<BackLink href={base} />}>
        {t.common.notFound}
      </Empty>
    );
  }

  return (
    <div className="profile-subpage stack">
      {current ? (
        <BackLink href={base} />
      ) : (
        <a href="/family" className="link-btn family-back">
          <Icon name="chevronLeft" size={20} /> {t.family.backToFamily}
        </a>
      )}
      <div className="notice family-context">
        <Icon name={canEdit ? "user" : "link"} />
        <span>{canEdit ? t.family.managingProfile(senior.firstName) : t.family.viewingSharedProfile(senior.firstName)}</span>
      </div>
      {!current ? (
        <div>
          <SeniorAccountEntry senior={senior} />
        </div>
      ) : null}
      {current === "outings" ? (
        <FamilySeniorOutings key={senior.id} senior={senior} />
      ) : current === "health" ? (
        <>
          <PageHead title={t.profile.healthTitle} />
          <SeniorHealthForm key={senior.id} senior={senior} showNotes={false} showHeading={false} />
        </>
      ) : current && isProfileDetailsSection(current) ? (
        <>
          <PageHead title={item?.label} />
          {canEdit ? (
            <ProfileForm key={`${senior.id}:${current}`} user={senior} section={current} />
          ) : (
            <SharedSeniorDetails senior={senior} section={current} />
          )}
        </>
      ) : (
        <ProfileDashboard user={senior} familyHref={base} />
      )}
    </div>
  );
}

function SharedSeniorDetails({ senior, section }: { senior: User; section: ProfileDetailsSection }) {
  const { t } = useI18n();
  if (section === "information") {
    return (
      <dl className="card family-profile-facts">
        <div>
          <dt>{t.auth.firstName}</dt>
          <dd>{senior.firstName}</dd>
        </div>
        <div>
          <dt>{t.auth.lastName}</dt>
          <dd>{senior.lastName}</dd>
        </div>
        <div>
          <dt>{t.profile.sector}</dt>
          <dd>{t.sectors[senior.sector]}</dd>
        </div>
      </dl>
    );
  }
  if (section === "interests") {
    return (
      <div className="card">{senior.interests.length ? <Interests list={senior.interests} /> : <p>{t.family.noSharedDetails}</p>}</div>
    );
  }
  return (
    <div className="card">
      {senior.availability.length ? (
        <ul className="chip-list family-profile-slots">
          {senior.availability.map((slot) => {
            const [day, moment] = slot.split("-") as [DayKey, Moment];
            return (
              <li key={slot} className="chip">
                {t.slot(t.days[day], t.moments[moment])}
              </li>
            );
          })}
        </ul>
      ) : (
        <p>{t.family.noSharedDetails}</p>
      )}
    </div>
  );
}
