"use client";

import { useParams } from "next/navigation";
import { OutingDetail } from "@/components/OutingDetail";
import { isLinked, missionById } from "@/lib/selectors";
import { useStore } from "@/lib/store";

export default function FamilyOutingPage() {
  const { id } = useParams<{ id: string }>();
  const { me, state } = useStore();
  if (!me) return null;
  const mission = missionById(state, id);
  const backHref = mission && isLinked(state, mission.seniorId, me.id) ? `/family/relatives/${mission.seniorId}/outings` : "/family";
  return <OutingDetail missionId={id} viewer={me} backHref={backHref} />;
}
