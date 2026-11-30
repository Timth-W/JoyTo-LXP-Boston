"use client";

import { useId, useState, type FormEvent } from "react";
import { useI18n } from "@/i18n";
import { HEALTH_RESTRICTIONS_MAX_LENGTH } from "@/lib/constants";
import { useStore } from "@/lib/store";
import { Icon } from "./Icon";
import { useToast } from "./ui";

export function SeniorHealthForm({ restrictions = "", showHeading = true }: { restrictions?: string; showHeading?: boolean }) {
  const { mutate } = useStore();
  const { t } = useI18n();
  const id = useId();
  const [notes, setNotes] = useState(restrictions);
  const [saving, setSaving] = useState(false);
  const [toast, showToast] = useToast();

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    try {
      const cleanNotes = notes.trim();
      await mutate("update-senior-health", { restrictions: cleanNotes });
      setNotes(cleanNotes);
      showToast(t.profile.saved);
    } catch {
      // The shared backend notice explains failed requests.
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="card profile-section" onSubmit={save} aria-busy={saving} aria-label={t.profile.healthTitle}>
      {showHeading ? (
        <div className="profile-section-head">
          <span className="profile-section-icon">
            <Icon name="heart" />
          </span>
          <h2>{t.profile.healthTitle}</h2>
        </div>
      ) : null}
      <p id={`${id}-instructions`}>{t.profile.healthHelp}</p>
      <div className="field">
        <label htmlFor={id}>
          {t.profile.healthNotes} <span className="muted small">({t.common.optional})</span>
        </label>
        <textarea
          id={id}
          className="input"
          rows={4}
          maxLength={HEALTH_RESTRICTIONS_MAX_LENGTH}
          value={notes}
          disabled={saving}
          onChange={(event) => setNotes(event.target.value)}
          aria-describedby={`${id}-instructions ${id}-privacy`}
        />
        <small id={`${id}-privacy`}>{t.profile.healthPrivacy}</small>
      </div>
      <div className="row">
        <button className="btn btn-block-mobile" type="submit" disabled={saving}>
          <Icon name="check" /> {saving ? t.profileEditor.saving : t.common.save}
        </button>
      </div>
      {toast}
    </form>
  );
}
