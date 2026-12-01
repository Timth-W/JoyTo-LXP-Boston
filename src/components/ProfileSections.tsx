"use client";

import { useParams } from "next/navigation";
import { useI18n } from "@/i18n";
import { canAccessSeniorHealth } from "@/lib/selectors";
import { useStore } from "@/lib/store";
import type { User } from "@/lib/types";
import { AccessibilityPreferences } from "./AccessibilityPreferences";
import { CompanionVerification } from "./CompanionVerification";
import { FamilySeniorsPanel, SeniorFamilyPanel } from "./FamilyLinks";
import type { IconName } from "./Icon";
import { ProfileMenuItem } from "./MobileUI";
import { ProfileForm } from "./ProfileForm";
import { SeniorHealthForm } from "./SeniorHealthForm";
import { BackLink, Empty, PageHead, Person } from "./ui";

export type ProfileDetailsSection = "information" | "interests" | "availability";
type Section = ProfileDetailsSection | "family" | "accessibility" | "health";

export function isProfileDetailsSection(value: string): value is ProfileDetailsSection {
  return value === "information" || value === "interests" || value === "availability";
}

export function useProfileSections(user?: User) {
  const { t } = useI18n();
  const { state } = useStore();
  const sections: { id: Section; icon: IconName; label: string }[] = [
    { id: "information", icon: "user", label: t.mobile.information },
    { id: "interests", icon: "leaf", label: t.profile.interests },
    { id: "availability", icon: "calendar", label: t.profile.availability },
    { id: "health", icon: "heart", label: t.profile.healthTitle },
    { id: "family", icon: "users", label: t.profile.familyTitle },
    { id: "accessibility", icon: "settings", label: t.mobile.accessibility },
  ];
  return sections.filter(({ id }) => {
    if (id === "family") return user?.role !== "companion";
    if (id === "health") return canAccessSeniorHealth(user, state.delegatedSenior);
    if (id === "interests" || id === "availability") return user?.role !== "family";
    return true;
  });
}

export function ProfileDashboard({ user, familyHref }: { user: User; familyHref?: string }) {
  const { t } = useI18n();
  const { state } = useStore();
  const sections = useProfileSections(user).filter(
    ({ id }) => (!familyHref || id === "health" || isProfileDetailsSection(id)) && (!state.delegatedSenior || id !== "family"),
  );
  const title = familyHref ? t.family.seniorProfile(user.firstName) : t.profile.title;
  const href = familyHref ?? `/${user.role}/profile`;
  return (
    <div className={familyHref ? "profile-dashboard stack" : "mobile-ui profile-dashboard"}>
      <h1>{title}</h1>
      <div className="card stack-sm">
        <Person user={user} size={56} subtitle={t.roles[user.role]} />
        <CompanionVerification user={user} />
      </div>
      <nav className="card profile-menu" aria-label={title}>
        {sections.map(({ id, label, icon }) => (
          <ProfileMenuItem key={id} href={`${href}/${id}`} icon={icon}>
            {label}
          </ProfileMenuItem>
        ))}
        {familyHref ? (
          <ProfileMenuItem href={`${familyHref}/outings`} icon="heart">
            {t.family.manageOutings}
          </ProfileMenuItem>
        ) : null}
      </nav>
    </div>
  );
}

export function ProfileSection() {
  const { section } = useParams<{ section: string }>();
  const { me, state } = useStore();
  const { t } = useI18n();
  const sections = useProfileSections(me);
  if (!me) return null;
  const item = sections.find(({ id }) => id === section);
  const home = `/${me.role}/profile`;
  if (!item || (state.delegatedSenior && item.id === "family"))
    return (
      <Empty icon="alert" action={<BackLink href={home} />}>
        {t.common.notFound}
      </Empty>
    );
  return (
    <div className="profile-subpage stack">
      <BackLink href={home} />
      <PageHead title={item.label} />
      {item.id === "accessibility" ? (
        <AccessibilityPreferences />
      ) : item.id === "health" ? (
        <SeniorHealthForm key={me.id} senior={me} showHeading={false} />
      ) : item.id === "family" ? (
        me.role === "senior" ? (
          <SeniorFamilyPanel senior={me} />
        ) : (
          <FamilySeniorsPanel family={me} />
        )
      ) : (
        <ProfileForm key={item.id} user={me} section={item.id} />
      )}
    </div>
  );
}
