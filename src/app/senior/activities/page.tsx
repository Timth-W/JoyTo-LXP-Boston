"use client";

import { ActivityCatalogue } from "@/components/ActivityCatalogue";
import { useStore } from "@/lib/store";

export default function ActivitiesPage() {
  const { me } = useStore();
  return me ? <ActivityCatalogue senior={me} /> : null;
}
