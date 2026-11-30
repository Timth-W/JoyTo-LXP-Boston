"use client";

import { useParams } from "next/navigation";
import { ActivityDetail } from "@/components/ActivityDetail";
import { useStore } from "@/lib/store";

export default function ActivityDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { me } = useStore();
  return me ? <ActivityDetail id={id} senior={me} /> : null;
}
