"use server";

import { redirect } from "next/navigation";
import { requireCurrentAccount } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/server";
import { saveMyArcherTrainingCourse } from "@/lib/v2/archer/course-service";
import type { ActivityCourseSnapshot } from "@/lib/models";

function formValue(formData: FormData, key: string): string {
  return String(formData.get(key) ?? "").trim();
}

export async function saveArcherTrainingCourseAction(formData: FormData): Promise<void> {
  await requireCurrentAccount();
  const sessionId = formValue(formData, "session_id");
  const courseName = formValue(formData, "course_name");
  const courseOrder = Number(formValue(formData, "course_order"));
  const snapshotText = formValue(formData, "configuration_snapshot");

  let snapshot: ActivityCourseSnapshot;
  try {
    const parsed: unknown = JSON.parse(snapshotText);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      redirect(`/v2/archer/seances/${encodeURIComponent(sessionId)}/parcours?erreur=configuration`);
    }
    snapshot = parsed as ActivityCourseSnapshot;
  } catch {
    redirect(`/v2/archer/seances/${encodeURIComponent(sessionId)}/parcours?erreur=configuration`);
  }

  const supabase = await createClient();
  try {
    await saveMyArcherTrainingCourse(supabase, {
      sessionId,
      courseOrder,
      courseName,
      configurationSnapshot: snapshot,
    });
  } catch {
    redirect(`/v2/archer/seances/${encodeURIComponent(sessionId)}/parcours?erreur=enregistrement`);
  }
  redirect(`/v2/archer/seances/${encodeURIComponent(sessionId)}/parcours?enregistre=1`);
}
