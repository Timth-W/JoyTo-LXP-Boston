"use client";

import { useId, useState } from "react";
import { useI18n } from "@/i18n";
import { outingShareMessage, type ShareableOuting } from "@/lib/outing-share";
import { Icon } from "./Icon";
import { CopyButton } from "./ui";

export function ShareOutingButton({ outing, block = false }: { outing: ShareableOuting; block?: boolean }) {
  const { t, f } = useI18n();
  const id = useId();
  const [preview, setPreview] = useState(false);
  const [sharing, setSharing] = useState(false);
  const message = outingShareMessage(outing, t, f);

  async function share() {
    if (sharing) return;
    if (!navigator.share) {
      setPreview(true);
      return;
    }
    setSharing(true);
    try {
      await navigator.share({ text: message });
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "AbortError")) setPreview(true);
    } finally {
      setSharing(false);
    }
  }

  return (
    <div className="stack-sm">
      <div>
        <button
          type="button"
          className={block ? "btn btn-secondary btn-block" : "btn btn-secondary btn-sm"}
          disabled={sharing}
          onClick={() => void share()}
        >
          <Icon name="send" size={20} /> {t.outingShare.action}
        </button>
      </div>
      {preview ? (
        <div className="field">
          <label htmlFor={id}>{t.outingShare.message}</label>
          <textarea id={id} className="input" rows={5} value={message} readOnly />
          <div>
            <CopyButton value={message} />
          </div>
        </div>
      ) : null}
    </div>
  );
}
