"use client";

import { useRouter } from "next/navigation";

export default function AddTrainingCourseButton({ sessionId }: { sessionId: string }) {
  const router = useRouter();

  return (
    <button
      type="button"
      onClick={() => router.push(`/v2/archer/seances/${encodeURIComponent(sessionId)}/parcours?nouveau=${Date.now()}#nouveau-parcours`)}
      className="rounded-lg bg-blue-700 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-800"
    >
      Ajouter un parcours
    </button>
  );
}
