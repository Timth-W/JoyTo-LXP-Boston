"use client";

/**
 * Schematic map of Paris with activity pins grouped by location.
 * Positions are stored in percent on each activity, so the map needs no external service.
 * Production: replace with a real map library (for example MapLibre) and coordinates.
 */
import { useState } from "react";
import { useI18n } from "@/i18n";
import { isRegistered } from "@/lib/selectors";
import { useStore } from "@/lib/store";
import type { Activity, SectorId, User } from "@/lib/types";
import { ActivityCard } from "./ActivityCard";
import { CATEGORY_ICON, Icon } from "./Icon";

const LABEL_POS: Record<SectorId, { x: number; y: number }> = {
  gardens: { x: 19, y: 62 },
  centre: { x: 51, y: 45 },
  university: { x: 54, y: 81 },
  station: { x: 73, y: 16 },
};

const SECTOR_POS: Record<SectorId, { x: number; y: number }> = {
  gardens: { x: 17, y: 52 },
  centre: { x: 50, y: 20 },
  station: { x: 87, y: 51 },
  university: { x: 46, y: 89 },
};

export function ActivityMap({
  activities,
  viewer,
  featured = false,
  activityHref,
}: {
  activities: Activity[];
  viewer?: User;
  featured?: boolean;
  activityHref?: (id: string) => string;
}) {
  const { state } = useStore();
  const { t, f } = useI18n();
  const [selected, setSelected] = useState<string | null>(null);
  const pins = new Map<string, Activity[]>();
  for (const activity of activities) {
    const key = `${activity.map.x}:${activity.map.y}`;
    const group = pins.get(key);
    if (group) group.push(activity);
    else pins.set(key, [activity]);
  }
  const activePin = selected && pins.has(selected) ? selected : pins.keys().next().value;
  const current = activePin ? (pins.get(activePin) ?? []) : [];
  const home = viewer ? SECTOR_POS[viewer.sector] : null;

  return (
    <div className={featured ? "catalogue-map-layout" : "stack"}>
      <div className="map" role="group" aria-label={t.senior.mapLegend}>
        <svg className="map-bg" viewBox="0 0 100 75" preserveAspectRatio="none" aria-hidden="true">
          <rect width="100" height="75" fill="#efe7d6" />
          {/* parks */}
          <path d="M4 22 Q14 14 28 18 Q36 26 30 40 Q18 46 8 40 Z" fill="#cfdccf" />
          <path d="M54 6 Q66 2 76 8 Q78 18 68 22 Q56 20 54 6 Z" fill="#cfdccf" />
          <path d="M8 56 Q16 50 26 56 Q28 66 18 70 Q8 68 8 56 Z" fill="#d9e3d6" />
          {/* river */}
          <path
            d="M-3 56 C22 57 30 40 43 36 S62 31 70 43 C78 52 86 55 103 58"
            fill="none"
            stroke="#c7d6de"
            strokeWidth="5"
            strokeLinecap="round"
          />
          {/* roads */}
          <g stroke="#fbf8f2" strokeWidth="1.6" fill="none" strokeLinecap="round">
            <path d="M0 30 H100" />
            <path d="M44 0 V75" />
            <path d="M0 48 Q30 44 60 46 T100 40" />
            <path d="M70 0 Q72 30 80 75" />
            <path d="M14 0 Q20 40 30 75" />
          </g>
          {/* blocks */}
          <g fill="#e3d8c2">
            <rect x="48" y="34" width="8" height="6" rx="1" />
            <rect x="58" y="34" width="9" height="6" rx="1" />
            <rect x="48" y="22" width="9" height="6" rx="1" />
            <rect x="74" y="34" width="8" height="5" rx="1" />
            <rect x="84" y="46" width="10" height="6" rx="1" />
            <rect x="32" y="34" width="8" height="8" rx="1" />
            <rect x="84" y="20" width="10" height="7" rx="1" />
          </g>
        </svg>
        {(Object.keys(SECTOR_POS) as SectorId[]).map((s) => (
          <span key={s} className="map-label" style={{ left: `${LABEL_POS[s].x}%`, top: `${LABEL_POS[s].y}%` }}>
            {t.sectors[s]}
          </span>
        ))}
        {home ? (
          <span className="map-home" style={{ left: `${home.x}%`, top: `${home.y}%` }}>
            <Icon name="home" size={16} /> {activityHref ? viewer?.firstName : t.senior.you}
          </span>
        ) : null}
        {Array.from(pins, ([key, group]) => {
          const a = group[0];
          const mine = viewer ? group.some((activity) => isRegistered(state, activity.id, viewer.id)) : false;
          return (
            <button
              key={key}
              type="button"
              className={`map-pin${mine ? " pin-mine" : ""}`}
              style={{ left: `${a.map.x}%`, top: `${a.map.y}%` }}
              aria-pressed={activePin === key}
              aria-label={
                group.length > 1 ? t.catalogue.mapActivitiesAt(group.length, f.text(a.place)) : `${f.text(a.title)}, ${f.date(a.start)}`
              }
              onClick={() => setSelected(key)}
            >
              <span className="pin-head">
                {group.length > 1 ? (
                  <span className="map-pin-count" aria-hidden="true">
                    {group.length}
                  </span>
                ) : (
                  <Icon name={CATEGORY_ICON[a.category]} size={18} />
                )}
              </span>
            </button>
          );
        })}
      </div>
      <div className="stack">
        {current.map((activity) => (
          <ActivityCard key={activity.id} activity={activity} viewer={viewer} featured={featured} activityHref={activityHref} />
        ))}
      </div>
    </div>
  );
}
