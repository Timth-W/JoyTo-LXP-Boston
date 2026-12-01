"use client";

import Link from "next/link";
import { JoyToPlusCard } from "@/components/JoyToPlusCard";
import { Badge, Empty, PageHead } from "@/components/ui";
import { useI18n } from "@/i18n";
import { missionById, outingPaymentsFor, userById, type StatusTone } from "@/lib/selectors";
import { useStore } from "@/lib/store";
import type { PaymentStatus } from "@/lib/types";

const TONE: Record<PaymentStatus, StatusTone> = { authorized: "info", captured: "ok", refunded: "neutral" };

export default function FamilyPaymentsPage() {
  const { state, me } = useStore();
  const { t, f } = useI18n();
  if (!me) return null;
  const { payments, paid, held } = outingPaymentsFor(state, me.id);

  return (
    <div className="stack-lg">
      <PageHead title={t.family.paymentsTitle} lead={t.family.paymentsLead} />
      <JoyToPlusCard />
      <div className="stats">
        <div className="card stat">
          <span className="stat-value">{f.money(paid)}</span>
          <span className="stat-label">{t.family.totalPaid}</span>
        </div>
        <div className="card stat">
          <span className="stat-value">{f.money(held)}</span>
          <span className="stat-label">{t.family.onHold}</span>
        </div>
      </div>

      <section className="stack">
        <h2>{t.nav.outings}</h2>
        {payments.length ? (
          <ul className="list card" style={{ paddingBlock: 4 }}>
            {payments.map((p) => {
              const m = missionById(state, p.missionId);
              const senior = m ? userById(state, m.seniorId) : undefined;
              return (
                <li key={p.id}>
                  <Link className="list-link" href={`/family/outings/${p.missionId}`}>
                    <span className="list-body">
                      <span className="list-title" style={{ display: "block" }}>
                        {m ? t.outingTypes[m.type] : ""} · {senior?.firstName}
                      </span>
                      <span className="muted small" style={{ display: "block" }}>
                        {m ? f.date(m.start) : ""}
                      </span>
                      <span style={{ display: "block", marginTop: 6 }}>
                        <Badge tone={TONE[p.status]}>{t.status.payment[p.status]}</Badge>
                      </span>
                    </span>
                    <strong style={{ color: "var(--navy)", fontVariantNumeric: "tabular-nums" }}>{f.money(p.cardCents)}</strong>
                  </Link>
                </li>
              );
            })}
          </ul>
        ) : (
          <Empty icon="wallet">{t.family.noPayments}</Empty>
        )}
      </section>
    </div>
  );
}
