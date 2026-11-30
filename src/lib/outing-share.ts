import type { Formatters } from "@/i18n";
import type { Dict } from "@/i18n/en";
import type { Activity, Mission } from "./types";

export type ShareableOuting = { activity: Activity; mission?: never } | { mission: Mission; activity?: Activity };

export function outingShareMessage({ activity, mission }: ShareableOuting, t: Dict, f: Formatters): string {
  const message = (title: string, date: string, place: string) => [
    t.outingShare.confirmed(title),
    t.outingShare.when(f.date(date)),
    t.outingShare.where(place),
  ];
  if (!mission) return message(f.text(activity.title), activity.start, f.text(activity.place)).join("\n");

  const lines = activity
    ? message(f.text(activity.title), activity.start, f.text(activity.place))
    : message(t.outingTypes[mission.type], mission.start, t.sectors[mission.sector]);
  if (mission.meetingPoint) {
    lines.push(
      activity && activity.start !== mission.start
        ? t.outingShare.timedMeeting(mission.meetingPoint, f.date(mission.start))
        : t.outing.meetingAt(mission.meetingPoint),
    );
  }
  return lines.join("\n");
}
