"use client";

/**
 * Relatives can add a senior they manage or link to an existing account with an invite code.
 */
import Image from "next/image";
import Link from "next/link";
import { useId, useState, type FormEvent } from "react";
import { useI18n } from "@/i18n";
import { RELATION_IDS, SECTOR_IDS } from "@/lib/constants";
import { linksOfFamily, linksOfSenior, userById } from "@/lib/selectors";
import { useStore } from "@/lib/store";
import type { FamilyLink, Relation, SectorId, User } from "@/lib/types";
import { Icon } from "./Icon";
import { ConfirmAction } from "./MobileUI";
import { CopyButton, Person, useToast } from "./ui";

export function FamilyIllustration() {
  return (
    <div className="mobile-ui family-illustration">
      <Image src="/joyto-family.png" alt="" fill unoptimized />
    </div>
  );
}

function LinkRow({ link, other, viewer }: { link: FamilyLink; other: User; viewer: User }) {
  const { mutate } = useStore();
  const { t } = useI18n();
  const [confirming, setConfirming] = useState(false);
  const [confirmingAccess, setConfirmingAccess] = useState(false);
  const [changingAccess, setChangingAccess] = useState(false);
  const question = viewer.role === "senior" ? t.profile.removeConfirm(other.firstName) : t.family.unlinkConfirm(other.firstName);

  async function changeAccess(granted: boolean) {
    if (changingAccess) return;
    setChangingAccess(true);
    try {
      await mutate("set-family-senior-access", { linkId: link.id, granted });
      setConfirmingAccess(false);
    } catch {
      // The shared backend notice explains failed requests.
    } finally {
      setChangingAccess(false);
    }
  }
  return (
    <li className={`family-link-row${viewer.role === "senior" ? " family-link-row-senior" : ""}`}>
      <div className="list-body">
        {viewer.role === "family" ? (
          <Link href={`/family/relatives/${other.id}`} className="list-link">
            <Person user={other} subtitle={other.managed ? t.family.managedProfile : t.relations[link.relation]} />
            <Icon name="chevronRight" size={20} />
          </Link>
        ) : (
          <Person user={other} subtitle={t.relations[link.relation]} />
        )}
      </div>
      {!other.managed ? (
        <div className="family-link-actions">
          {viewer.role === "senior" ? (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={changingAccess}
              onClick={() => (link.seniorAccessGranted ? void changeAccess(false) : setConfirmingAccess(true))}
            >
              {link.seniorAccessGranted ? t.family.revokeSeniorAccess : t.family.grantSeniorAccess}
            </button>
          ) : null}
          {confirming ? (
            <>
              <span className="small strong family-link-question">{question}</span>
              <button
                type="button"
                className="btn btn-danger-solid btn-sm"
                onClick={() => void mutate("unlink-family", { linkId: link.id, byUserId: viewer.id }).catch(() => undefined)}
              >
                {viewer.role === "senior" ? t.profile.removeLink : t.family.unlink}
              </button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setConfirming(false)}>
                {t.common.cancel}
              </button>
            </>
          ) : (
            <button type="button" className="btn btn-danger btn-sm" onClick={() => setConfirming(true)}>
              {viewer.role === "senior" ? t.profile.removeLink : t.family.unlink}
            </button>
          )}
        </div>
      ) : null}
      {confirmingAccess ? (
        <ConfirmAction
          title={t.family.grantSeniorAccess}
          onCancel={() => setConfirmingAccess(false)}
          onConfirm={() => void changeAccess(true)}
        >
          <p>{t.family.grantSeniorAccessHelp(other.firstName)}</p>
        </ConfirmAction>
      ) : null}
    </li>
  );
}

function ManagedSeniorForm({ onAdded }: { onAdded: () => void }) {
  const { mutate } = useStore();
  const { t } = useI18n();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const fields = new FormData(event.currentTarget);
    const firstName = String(fields.get("firstName") ?? "").trim();
    const lastName = String(fields.get("lastName") ?? "").trim();
    if (!firstName || !lastName) return setError(true);
    setPending(true);
    setError(false);
    try {
      await mutate("add-managed-senior", {
        firstName,
        lastName,
        sector: fields.get("sector") as SectorId,
        relation: fields.get("relation") as Relation,
      });
      onAdded();
    } catch {
      // The shared backend notice explains failed requests.
    } finally {
      setPending(false);
    }
  }

  return (
    <form className="form" aria-busy={pending} onSubmit={submit}>
      <div className="fields-2">
        <label className="field">
          {t.auth.firstName}
          <input className="input" name="firstName" maxLength={100} required />
        </label>
        <label className="field">
          {t.auth.lastName}
          <input className="input" name="lastName" maxLength={100} required />
        </label>
        <label className="field">
          {t.auth.relation}
          <select className="input" name="relation" defaultValue="other">
            {RELATION_IDS.map((relation) => (
              <option key={relation} value={relation}>
                {t.relations[relation]}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          {t.profile.sector}
          <select className="input" name="sector" defaultValue="centre">
            {SECTOR_IDS.map((sector) => (
              <option key={sector} value={sector}>
                {t.sectors[sector]}
              </option>
            ))}
          </select>
        </label>
      </div>
      {error ? (
        <p className="error" role="alert">
          {t.family.lovedOneNameRequired}
        </p>
      ) : null}
      <div className="row">
        <button type="submit" className="btn" disabled={pending}>
          {pending ? t.profileEditor.saving : t.family.saveLovedOne}
        </button>
      </div>
    </form>
  );
}

export function FamilySetup({ family }: { family: User }) {
  const { t } = useI18n();
  const id = useId();
  const [choice, setChoice] = useState<"link" | "create" | null>(null);
  const close = () => setChoice(null);
  const options = [
    { value: "link", title: t.family.connectTitle, help: t.family.connectLead, icon: "link" },
    { value: "create", title: t.family.createLovedOne, help: t.family.addLovedOneHelp, icon: "plus" },
  ] as const;

  return (
    <section className="stack" aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`}>{t.family.addLovedOne}</h2>
      <div className="family-card-grid">
        {options.map(({ value, title, help, icon }) => (
          <button
            key={value}
            type="button"
            className="card card-link family-setup-choice"
            aria-expanded={choice === value}
            aria-controls={`${id}-${value}`}
            onClick={() => setChoice(choice === value ? null : value)}
          >
            <span className="row-between">
              <span className="cat-icon">
                <Icon name={icon} size={22} />
              </span>
              <Icon name={choice === value ? "chevronDown" : "chevronRight"} size={20} />
            </span>
            <strong>{title}</strong>
            <span className="muted small">{help}</span>
          </button>
        ))}
      </div>
      <div id={`${id}-link`} hidden={choice !== "link"}>
        {choice === "link" ? (
          <div className="card">
            <ConnectForm family={family} onLinked={close} />
          </div>
        ) : null}
      </div>
      <div id={`${id}-create`} hidden={choice !== "create"}>
        {choice === "create" ? (
          <div className="card">
            <ManagedSeniorForm onAdded={close} />
          </div>
        ) : null}
      </div>
    </section>
  );
}

/** Senior side: invite code + list of relatives. */
export function SeniorFamilyPanel({ senior }: { senior: User }) {
  const { state, mutate } = useStore();
  const { t } = useI18n();
  const links = linksOfSenior(state, senior.id);
  const [regenerating, setRegenerating] = useState(false);
  const [confirmCode, setConfirmCode] = useState(false);
  const [shareError, setShareError] = useState(false);
  const [accessCode, setAccessCode] = useState("");
  const [creatingAccessCode, setCreatingAccessCode] = useState(false);
  const [toast, showToast] = useToast();
  async function shareCode() {
    if (!senior.inviteCode) return;
    setShareError(false);
    const text = t.mobile.inviteMessage(senior.inviteCode);
    try {
      if (navigator.share) await navigator.share({ text });
      else {
        await navigator.clipboard.writeText(text);
        showToast(t.mobile.copiedInvite);
      }
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "AbortError")) setShareError(true);
    }
  }
  async function regenerateCode() {
    if (regenerating) return;
    setConfirmCode(false);
    setRegenerating(true);
    try {
      await mutate("regenerate-invite-code", { seniorId: senior.id });
    } catch {
      /* The shared backend notice explains failed requests. */
    } finally {
      setRegenerating(false);
    }
  }
  async function generateAccessCode() {
    if (creatingAccessCode) return;
    setCreatingAccessCode(true);
    try {
      setAccessCode(await mutate("create-senior-access-invite", {}));
    } catch {
      // The shared backend notice explains failed requests.
    } finally {
      setCreatingAccessCode(false);
    }
  }
  return (
    <section className="card profile-family-panel" aria-labelledby="family-title">
      <FamilyIllustration />
      <h2 id="family-title" className="row" style={{ fontSize: "1.25rem", gap: 10 }}>
        <Icon name="users" /> {t.mobile.familyHeading}
      </h2>
      <p className="muted">{t.mobile.familyPermissions}</p>
      <div className="profile-invitation">
        <span className="label">{t.profile.inviteCode}</span>
        <div className="code-box">
          <span className="code-value" data-testid="invite-code">
            {senior.inviteCode}
          </span>
          <div className="row">
            <CopyButton value={senior.inviteCode ?? ""} />
          </div>
        </div>
        <button type="button" className="btn btn-block" disabled={!senior.inviteCode} onClick={() => void shareCode()}>
          <Icon name="link" /> {t.mobile.shareInvite}
        </button>
        {shareError ? (
          <p className="error" role="alert">
            {t.mobile.inviteError}
          </p>
        ) : null}
        <button type="button" className="btn btn-ghost btn-sm" disabled={regenerating} onClick={() => setConfirmCode(true)}>
          <Icon name="refresh" size={18} /> {t.profile.regenerate}
        </button>
        <small className="help">{t.profileEditor.codeHelp}</small>
        <ol className="profile-invite-steps">
          {t.profileEditor.inviteSteps.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
      </div>
      <section className="profile-invitation" aria-label={t.family.seniorAccessCode}>
        <h3>{t.family.seniorAccessCode}</h3>
        <p className="small">{t.family.seniorAccessCodeHelp}</p>
        <button
          type="button"
          className="btn btn-secondary btn-block"
          disabled={creatingAccessCode}
          onClick={() => void generateAccessCode()}
        >
          <Icon name="link" /> {t.family.createSeniorAccessCode}
        </button>
        {accessCode ? (
          <div className="stack-sm">
            <output className="code-value senior-access-code" data-testid="senior-access-code">
              {accessCode}
            </output>
            <div>
              <CopyButton value={accessCode} />
            </div>
          </div>
        ) : null}
      </section>
      <h3 className="profile-relatives-title">{t.profileEditor.linkedRelatives}</h3>
      {links.length ? (
        <ul className="list">
          {links.map((l) => {
            const other = userById(state, l.familyId);
            return other ? <LinkRow key={l.id} link={l} other={other} viewer={senior} /> : null;
          })}
        </ul>
      ) : (
        <div className="profile-family-empty">
          <Icon name="users" size={26} />
          <p>{t.profile.noFamily}</p>
        </div>
      )}
      {confirmCode ? (
        <ConfirmAction title={t.mobile.renewInvite} onCancel={() => setConfirmCode(false)} onConfirm={() => void regenerateCode()}>
          <p>{t.mobile.renewInviteHelp}</p>
        </ConfirmAction>
      ) : null}
      {toast}
    </section>
  );
}

/** Relative side: form to enter a code. */
function ConnectForm({ family, onLinked }: { family: User; onLinked: () => void }) {
  const { mutate } = useStore();
  const { t } = useI18n();
  const [code, setCode] = useState("");
  const [relation, setRelation] = useState<Relation>("daughter");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (pending) return;
    if (!code.trim()) return setError(t.auth.errors.code);
    setPending(true);
    try {
      const result = await mutate("link-by-code", { familyId: family.id, code, relation });
      if (typeof result === "string") return setError(result === "alreadyLinked" ? t.auth.errors.alreadyLinked : t.auth.errors.code);
      setError(null);
      setCode("");
      onLinked();
    } catch {
      // The shared backend notice explains the failed request.
    } finally {
      setPending(false);
    }
  }

  return (
    <form className="form" onSubmit={submit} noValidate aria-busy={pending}>
      <div className="fields-2">
        <div className="field">
          <label htmlFor="cn-code">{t.auth.inviteCode}</label>
          <input
            id="cn-code"
            className="input"
            placeholder="JOY-0000"
            autoCapitalize="characters"
            value={code}
            aria-invalid={Boolean(error)}
            aria-describedby="cn-code-help"
            onChange={(e) => {
              setCode(e.target.value);
              setError(null);
            }}
          />
          {error ? (
            <span className="error" id="cn-code-help" role="alert">
              {error}
            </span>
          ) : (
            <small id="cn-code-help">{t.family.linkCodeHelp}</small>
          )}
        </div>
        <div className="field">
          <label htmlFor="cn-relation">{t.auth.relation}</label>
          <select id="cn-relation" className="input" value={relation} onChange={(e) => setRelation(e.target.value as Relation)}>
            {RELATION_IDS.map((r) => (
              <option key={r} value={r}>
                {t.relations[r]}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className="row">
        <button type="submit" className="btn btn-block-mobile" disabled={pending}>
          <Icon name="link" /> {t.family.connect}
        </button>
      </div>
    </form>
  );
}

/** Relative side: list of linked seniors and the connect form. */
export function FamilySeniorsPanel({ family }: { family: User }) {
  const { state } = useStore();
  const { t } = useI18n();
  const links = linksOfFamily(state, family.id);
  return (
    <>
      <section className="card" aria-labelledby="linked-title">
        <FamilyIllustration />
        <h2 id="linked-title" className="row" style={{ fontSize: "1.25rem", gap: 10 }}>
          <Icon name="users" /> {t.family.linkedSeniors}
        </h2>
        {links.length ? (
          <ul className="list">
            {links.map((l) => {
              const other = userById(state, l.seniorId);
              return other ? <LinkRow key={l.id} link={l} other={other} viewer={family} /> : null;
            })}
          </ul>
        ) : (
          <p className="muted">{t.family.noLinked}</p>
        )}
      </section>
      <FamilySetup family={family} />
    </>
  );
}
