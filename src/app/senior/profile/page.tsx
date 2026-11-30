"use client";

import { SeniorFamilyPanel } from "@/components/FamilyLinks";
import { ProfileDashboard } from "@/components/ProfileSections";
import { ProfileForm } from "@/components/ProfileForm";
import { SeniorHealthForm } from "@/components/SeniorHealthForm";
import { PageHead } from "@/components/ui";
import { useI18n } from "@/i18n";
import { canAccessSeniorHealth } from "@/lib/selectors";
import { useStore } from "@/lib/store";

export default function SeniorProfilePage() {
  const { me, state } = useStore();
  const { t } = useI18n();
  if (!me) return null;
  const showHealth = canAccessSeniorHealth(me, state.delegatedSenior);
  return (
    <>
      <ProfileDashboard user={me} />
      <div className="desktop-ui profile-page">
        <PageHead title={t.profile.title} eyebrow={t.profileEditor.eyebrow} lead={t.profileEditor.lead} />
        <div className={state.delegatedSenior && !showHealth ? "profile-subpage" : "profile-page-layout"}>
          <ProfileForm user={me} />
          {showHealth || !state.delegatedSenior ? (
            <div className="stack-lg">
              {showHealth ? <SeniorHealthForm key={me.id} restrictions={me.healthRestrictions} /> : null}
              {state.delegatedSenior ? null : <SeniorFamilyPanel senior={me} />}
            </div>
          ) : null}
        </div>
      </div>
    </>
  );
}
