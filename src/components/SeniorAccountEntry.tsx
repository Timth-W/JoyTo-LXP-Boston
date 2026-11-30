"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { useI18n } from "@/i18n";
import { HOME_BY_ROLE } from "@/lib/constants";
import { useStore } from "@/lib/store";
import type { User } from "@/lib/types";
import { Icon } from "./Icon";

export function SeniorAccountEntry({ senior, onCard = false }: { senior: User; onCard?: boolean }) {
  const { mutate } = useStore();
  const { t } = useI18n();
  const [pending, setPending] = useState(false);
  const [prompt, setPrompt] = useState(false);
  const [invalidCode, setInvalidCode] = useState(false);

  async function enter(accessCode?: string) {
    if (pending) return;
    setPending(true);
    setInvalidCode(false);
    try {
      const result = await mutate("enter-senior-account", { seniorId: senior.id, accessCode });
      if (result === "entered") {
        window.location.replace(HOME_BY_ROLE.senior);
        return;
      }
      setInvalidCode(result === "invalidCode");
      setPrompt(true);
    } catch {
      // The shared backend notice explains failed requests.
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <button type="button" className={onCard ? "link-btn family-summary-action" : "btn"} disabled={pending} onClick={() => void enter()}>
        {t.family.enterSeniorAccount(senior.firstName)} <Icon name="chevronRight" size={20} />
      </button>
      {prompt ? (
        <SeniorAccessDialog
          senior={senior}
          pending={pending}
          invalidCode={invalidCode}
          onChange={() => setInvalidCode(false)}
          onClose={() => setPrompt(false)}
          onSubmit={enter}
        />
      ) : null}
    </>
  );
}

function SeniorAccessDialog({
  senior,
  pending,
  invalidCode,
  onChange,
  onClose,
  onSubmit,
}: {
  senior: User;
  pending: boolean;
  invalidCode: boolean;
  onChange: () => void;
  onClose: () => void;
  onSubmit: (code?: string) => Promise<void>;
}) {
  const { t } = useI18n();
  const id = useId();
  const ref = useRef<HTMLDialogElement>(null);
  const [code, setCode] = useState("");

  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  function submit(event: FormEvent) {
    event.preventDefault();
    void onSubmit(code.trim() || undefined);
  }

  return (
    <dialog
      ref={ref}
      className="action-dialog"
      aria-labelledby={`${id}-title`}
      onCancel={(event) => {
        event.preventDefault();
        if (!pending) onClose();
      }}
    >
      <h2 id={`${id}-title`}>{t.family.enterSeniorAccount(senior.firstName)}</h2>
      <form className="form" onSubmit={submit} aria-busy={pending}>
        <p>{t.family.enterSeniorCodeHelp(senior.firstName)}</p>
        <div className="field">
          <label htmlFor={`${id}-code`}>{t.family.seniorAccessCode}</label>
          <input
            id={`${id}-code`}
            name="seniorAccessCode"
            className="input"
            value={code}
            autoCapitalize="characters"
            autoComplete="off"
            maxLength={64}
            aria-invalid={invalidCode}
            aria-describedby={invalidCode ? `${id}-error` : undefined}
            onChange={(event) => {
              setCode(event.target.value);
              onChange();
            }}
          />
          {invalidCode ? (
            <span className="error" id={`${id}-error`} role="alert">
              {t.family.invalidSeniorAccessCode}
            </span>
          ) : null}
        </div>
        <div className="action-dialog-buttons">
          <button type="button" className="btn btn-secondary" disabled={pending} onClick={onClose}>
            {t.common.cancel}
          </button>
          <button type="submit" className="btn" disabled={pending}>
            {code.trim() ? t.family.openSeniorAccount : t.family.checkSeniorAccountAccess}
          </button>
        </div>
      </form>
    </dialog>
  );
}
