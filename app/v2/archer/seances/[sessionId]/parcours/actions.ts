"use server";

import { redirect } from "next/navigation";
import { requireCurrentAccount } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/server";
import { appendMyArcherTrainingOpenCourseTargets, deleteMyArcherTrainingCourse, duplicateMyArcherTrainingCourse, renameMyArcherTrainingCourse, reorderMyArcherTrainingCourses, saveMyArcherTrainingCourse, updateMyArcherTrainingCourse, validateMyArcherTrainingOpenCourseTargetCount } from "@/lib/v2/archer/course-service";
import type { ActivityCourseSnapshot } from "@/lib/models";

function formValue(formData: FormData, key: string): string {
  return String(formData.get(key) ?? "").trim();
}

async function deletePendingTrainingPhotos(supabase: Awaited<ReturnType<typeof createClient>>, formData: FormData): Promise<void> {
  const raw = formValue(formData, "deleted_photo_paths");
  if (!raw) return;
  let paths: unknown;
  try { paths = JSON.parse(raw); } catch { return; }
  if (!Array.isArray(paths) || paths.length > 100 || paths.some((path) => typeof path !== "string" || path.length > 1024)) return;
  const auth = await supabase.auth.getUser();
  if (auth.error || !auth.data.user || paths.some((path) => !path.startsWith(auth.data.user.id + "/"))) return;
  if (paths.length) await supabase.storage.from("archer-training-target-photos").remove(paths);
}

function courseUrl(sessionId: string, status: string): string {
  return `/v2/archer/seances/${encodeURIComponent(sessionId)}/parcours?${status}`;
}

export async function saveArcherTrainingCourseAction(formData: FormData): Promise<void> {
  await requireCurrentAccount();

  const sessionId = formValue(formData, "session_id");
  const courseName = formValue(formData, "course_name");
  const courseOrder = Number(formValue(formData, "course_order"));
  const editCourseId = formValue(formData, "edit_course_id");
  const snapshotText = formValue(formData, "configuration_snapshot");

  // Reject oversized or malformed payloads before parsing or opening a database client.
  if (snapshotText.length === 0 || snapshotText.length > 1_000_000) {
    redirect(courseUrl(sessionId, "erreur=configuration"));
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(snapshotText);
  } catch {
    redirect(courseUrl(sessionId, "erreur=configuration"));
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    redirect(courseUrl(sessionId, "erreur=configuration"));
  }

  const supabase = await createClient();
  let saveError = false;
  try {
    if (editCourseId) {
      await updateMyArcherTrainingCourse(supabase, {
        courseId: editCourseId,
        sessionId,
        courseOrder,
        courseName,
        configurationSnapshot: parsed as ActivityCourseSnapshot,
      });
    } else {
      await saveMyArcherTrainingCourse(supabase, {
        sessionId,
        courseOrder,
        courseName,
        configurationSnapshot: parsed as ActivityCourseSnapshot,
      });
    }
  } catch {
    saveError = true;
  }

  if (saveError) redirect(editCourseId
    ? `/v2/archer/seances/${encodeURIComponent(sessionId)}/parcours?modifier=${encodeURIComponent(editCourseId)}&erreur=modification`
    : courseUrl(sessionId, "erreur=enregistrement"));
  await deletePendingTrainingPhotos(supabase, formData);
  redirect(courseUrl(sessionId, editCourseId ? "modifie=1" : "enregistre=1"));
}

export async function validateArcherTrainingOpenCourseTargetCountAction(formData:FormData):Promise<void>{
 await requireCurrentAccount();
 const sessionId=formValue(formData,"session_id");
 const courseId=formValue(formData,"course_id");
 const targetCount=Number(formValue(formData,"target_count"));
 if(!sessionId||!courseId||!Number.isInteger(targetCount)||targetCount<1||targetCount>1000){
  redirect(courseUrl(sessionId,"erreur=nombre-final"));
 }
 const supabase=await createClient();
 try{
  await validateMyArcherTrainingOpenCourseTargetCount(supabase,{courseId,targetCount});
 }catch{
  redirect(courseUrl(sessionId,"erreur=validation-open"));
 }
 redirect(courseUrl(sessionId,"nombre-final-valide=1"));
}

export async function appendArcherTrainingOpenCourseTargetsAction(formData:FormData):Promise<void>{
 await requireCurrentAccount();
 const sessionId=formValue(formData,"session_id");
 const courseId=formValue(formData,"course_id");
 const snapshotText=formValue(formData,"configuration_snapshot");
 if(!sessionId||!courseId||snapshotText.length===0||snapshotText.length>1_000_000){
  redirect(courseUrl(sessionId,"erreur=ajout-cibles"));
 }
 let parsed:unknown;
 try{parsed=JSON.parse(snapshotText);}catch{redirect(courseUrl(sessionId,"erreur=ajout-cibles"));}
 if(!parsed||typeof parsed!=="object"||Array.isArray(parsed)){
  redirect(courseUrl(sessionId,"erreur=ajout-cibles"));
 }
 const supabase=await createClient();
 try{
  await appendMyArcherTrainingOpenCourseTargets(supabase,{courseId,configurationSnapshot:parsed as ActivityCourseSnapshot});
 }catch{
  redirect(courseUrl(sessionId,"erreur=ajout-cibles"));
 }
 await deletePendingTrainingPhotos(supabase, formData);
 redirect(courseUrl(sessionId,"cibles-ajoutees=1"));
}

export async function renameArcherTrainingCourseAction(formData:FormData):Promise<void>{
 await requireCurrentAccount();
 const sessionId=formValue(formData,"session_id");
 const courseId=formValue(formData,"course_id");
 const courseName=formValue(formData,"course_name");
 if(!sessionId||!courseId||courseName.trim().length<1||courseName.trim().length>160) redirect(courseUrl(sessionId,"erreur=renommage"));
 const supabase=await createClient();
 try{ await renameMyArcherTrainingCourse(supabase,{courseId,courseName}); }
 catch{ redirect(courseUrl(sessionId,"erreur=renommage")); }
 redirect(courseUrl(sessionId,"renomme=1"));
}

export async function reorderArcherTrainingCoursesAction(formData:FormData):Promise<void>{
 await requireCurrentAccount();
 const sessionId=formValue(formData,"session_id");
 const orderText=formValue(formData,"course_ids");
 let courseIds:unknown;
 try{courseIds=JSON.parse(orderText);}catch{redirect(courseUrl(sessionId,"erreur=ordre"));}
 if(!sessionId||!Array.isArray(courseIds)||courseIds.length<1||courseIds.length>100||courseIds.some(id=>typeof id!=="string")){
  redirect(courseUrl(sessionId,"erreur=ordre"));
 }
 const supabase=await createClient();
 try{await reorderMyArcherTrainingCourses(supabase,{sessionId,courseIds:courseIds as string[]});}
 catch{redirect(courseUrl(sessionId,"erreur=ordre"));}
 redirect(courseUrl(sessionId,"ordre-modifie=1"));
}

export async function deleteArcherTrainingCourseAction(formData:FormData):Promise<void>{
 await requireCurrentAccount();
 const sessionId=formValue(formData,"session_id");
 const courseId=formValue(formData,"course_id");
 if(!sessionId||!courseId) redirect(courseUrl(sessionId,"erreur=suppression"));
 const supabase=await createClient();
 try{ await deleteMyArcherTrainingCourse(supabase,{courseId}); }
 catch{ redirect(courseUrl(sessionId,"erreur=suppression-protegee")); }
 redirect(courseUrl(sessionId,"supprime=1"));
}

export async function duplicateArcherTrainingCourseAction(formData:FormData):Promise<void>{
 await requireCurrentAccount();
 const sessionId=formValue(formData,"session_id");
 const courseId=formValue(formData,"course_id");
 const courseName=formValue(formData,"course_name");
 if(!sessionId||!courseId||(courseName&&courseName.length>160)) redirect(courseUrl(sessionId,"erreur=duplication"));
 const supabase=await createClient();
 let duplicatedCourseId:string;
 try{
  duplicatedCourseId=await duplicateMyArcherTrainingCourse(supabase,{courseId,courseName:courseName||undefined});
 }catch{
  redirect(courseUrl(sessionId,"erreur=duplication"));
 }
 redirect(`/v2/archer/seances/${encodeURIComponent(sessionId)}/parcours?modifier=${encodeURIComponent(duplicatedCourseId)}&duplique=1#nouveau-parcours`);
}
