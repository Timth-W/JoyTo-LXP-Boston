"use client";

import { useId } from "react";
import { useI18n } from "@/i18n";
import { PRICING } from "@/lib/constants";
import { Icon } from "./Icon";

export function JoyToPlusCard() {
  const { t, f } = useI18n();
  const titleId = useId();
  const copy = t.family.joyToPlus;

  return (
    <section className="card card-sage stack-sm" aria-labelledby={titleId}>
      <h2 id={titleId} className="row">
        <Icon name="sparkle" /> {copy.title}
      </h2>
      <p className="strong">{copy.price(f.money(PRICING.joyToPlusMonthlyCents))}</p>
      <p className="small muted">{copy.demo}</p>
    </section>
  );
}
