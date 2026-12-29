export const instant = false;

import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { requireCurrentAccount } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/server";
import { listMyArcherTrainingCourses } from "@/lib/v2/archer/course-service";
import { listMyArcherTrainingSessions } from "@/lib/v2/archer/training-service";
import ArcherTrainingCourseEditor from "./course-editor";
import ArcherTrainingCourseDraftSidebar from "./course-draft-sidebar";
import AddTrainingCourseButton from "./add-course-button";
import ArcherTrainingRuleTemplateLibrary from "./rule-template-library";
import ArcherTrainingRuleTemplateBuilder from "./rule-template-builder";
import { listMyArcherTrainingRuleTemplates } from "@/lib/v2/archer/rule-template-service";
import type { TrainingCourseTargetDraft } from "@/lib/v2/archer/training-course-draft";
import { duplicateArcherTrainingCourseAction, deleteArcherTrainingCourseAction } from "./actions";

export default async function ArcherTrainingCoursesPage({
  params, searchParams,
}: {
  params: Promise<{ sessionId: string }>;
  searchParams: Promise<{ nombre_final_valide?: string; ordre_modifie?: string; renomme?: string; duplique?: string; supprime?: string; enregistre?: string; modifie?: string; modifier?: string; "cibles-ajoutees"?: string; "modele-enregistre"?: string; "modele-supprime"?: string; ajouter_cibles?: string; creer_format?: string; nouveau?: string; erreur?: string }>;
}) {
  await connection();
  await requireCurrentAccount();
  const [{ sessionId }, query] = await Promise.all([params, searchParams]);
  const supabase = await createClient();
  const sessions = await listMyArcherTrainingSessions(supabase);
  const session = sessions.find((item) => item.id === sessionId);
  if (!session) notFound();

  const [courses, templates] = await Promise.all([
    listMyArcherTrainingCourses(supabase, sessionId),
    listMyArcherTrainingRuleTemplates(supabase),
  ]);
  const photoPaths = [...new Set(courses.flatMap((course) => course.configuration_snapshot.targets.flatMap((target) => [
    target.target.photoPath,
    ...target.components.map((component) => component.component.photoPath),
  ]).filter((value): value is string => Boolean(value))))];
  const photoRows = await Promise.all(photoPaths.map(async (photoPath) => {
    const { data } = await supabase.storage.from("archer-training-target-photos").createSignedUrl(photoPath, 3600);
    return [photoPath, data?.signedUrl ?? ""] as const;
  }));
  const photoUrls = Object.fromEntries(photoRows.filter(([, url]) => Boolean(url)));
  const editingCourse = query.modifier ? courses.find((course) => course.id === query.modifier) : undefined;
  const editingSnapshot = editingCourse?.configuration_snapshot;
  const editingFormatId = editingSnapshot?.course.shootingFormatId ?? "";
  const editingFormat = editingSnapshot?.rulesetSnapshot?.configuration.shootingFormats?.find((format) => format.id === editingFormatId);
  const editingPreset = editingFormatId === "seed-format-ifaa-animal-round" ? "animal-round"
    : editingFormatId === "seed-format-two-shoot-ffta" ? "two-shoot-ffta"
    : editingFormatId === "seed-format-two-shoot" ? "two-shoot-fftl"
    : editingSnapshot?.rulesetSnapshot?.federationId === "fed-ffta" ? "two-shoot-ffta"
    : editingFormat?.scoreAggregation === "first_hit" ? "animal-round"
    : editingFormat ? "two-shoot-fftl" : "";
  const editingFederationId = editingSnapshot?.rulesetSnapshot?.federationId;
  const editingRegulation = editingFederationId === "fed-ffta" ? "fed-ffta" : editingFederationId === "fed-fftl" ? "fed-fftl" : "amical";
  const editingTargetsRaw = editingSnapshot?.targets.map((item) => {
    const shooting = item.shootingConfigurations.find((entry) => entry.configuration.shootingFormatId === editingFormatId)?.configuration;
    const positions = item.positions.slice().sort((a, b) => a.order - b.order);
    const components = item.components.map((entry) => {
      const link = item.componentPositions.find((candidate) => candidate.targetComponentId === entry.component.id);
      const positionCode = positions.find((position) => position.id === link?.targetPositionId)?.code ?? positions[0]?.code ?? "A";
      return {
        name: entry.component.name ?? "",
        positionCode,
        arrowsAllowed: typeof link?.arrowsAllowed === "number" ? link.arrowsAllowed : "",
        photoPath: entry.component.photoPath,
      };
    });
    const firstComponent = item.components[0]?.component;
    return {
      name: item.target.name ?? "",
      validated: true,
      category: item.target.category,
      distanceYards: item.target.distanceYards,
      targetTypeId: item.target.kind === "simple" ? item.target.targetTypeId : firstComponent?.targetTypeId,
      targetConfigurationId: item.target.kind === "simple" ? item.target.targetConfigurationId : firstComponent?.targetConfigurationId,
      kind: item.target.kind,
      compositeType: item.target.compositeType ?? "herd",
      positionCodes: positions.map((position) => position.code),
      arrowsAllowed: typeof shooting?.arrowsAllowed === "number" ? shooting.arrowsAllowed : "",
      stopAfterScoringHit: shooting?.stopAfterScoringHit ?? "",
      scoreAggregation: shooting?.scoreAggregation ?? "",
      spotCountingEnabled: shooting?.spotCounting?.enabled ?? "",
      maxSpotsPerComponent: shooting?.spotCounting?.maxPerComponent ?? "",
      components,
      photoPath: item.target.photoPath,
    };
  }) ?? [];
  // For a fixed course, the declared target count is authoritative. Ignore any
  // stale trailing target rows that may have entered an older duplicated snapshot.
  const editingTargets = editingSnapshot?.course.targetMode === "fixed"
    && typeof editingSnapshot.course.targetCount === "number"
    ? editingTargetsRaw.slice(0, editingSnapshot.course.targetCount)
    : editingTargetsRaw;
  return (
    <main className="v2-shell v2-auth-shell v2-training-course-shell">
      <section className="v2-auth-card v2-account-card v2-training-course-card" aria-labelledby="training-courses-title">
        <Link className="v2-auth-brand" href={`/v2/archer/seances/${sessionId}`}>← Retour à la gestion de l’entraînement</Link>
        <p className="v2-eyebrow">ESPACE ARCHER · ENTRAÎNEMENT PERSONNEL</p>
        <h1 id="training-courses-title">Parcours de la séance</h1>
        <p className="v2-auth-intro">{session.title} · {new Intl.DateTimeFormat("fr-FR", { dateStyle: "long", timeZone: "UTC" }).format(new Date(session.training_date + "T12:00:00Z"))}{session.planned_start_at ? " · " + session.planned_start_at.slice(11,16) : ""}{session.planned_end_at ? " – " + session.planned_end_at.slice(11,16) : ""}</p>
        <p>Mode : {session.training_mode === "collective" ? "collectif — programme commun à tous les participants" : "individuel — plusieurs parcours possibles"}</p>
        {session.training_mode === "collective" ? <p><Link className="v2-org-edit-link" href={`/v2/archer/seances/${sessionId}/participants`}>Gérer les participants de cette séance →</Link></p> : null}
        <p>Chaque parcours est enregistré comme une configuration propre à cette séance. Une modification ultérieure d’un autre entraînement ne doit pas modifier cet instantané.</p>
        {query.enregistre === "1" ? <p className="v2-auth-success" role="status">Le parcours et sa configuration ont été enregistrés.</p> : null}
        {query.modifie === "1" ? <p className="v2-auth-success" role="status">Le parcours a été modifié. Sa configuration mise à jour est enregistrée.</p> : null}
        {query["cibles-ajoutees"] === "1" ? <p className="v2-auth-success" role="status">Les nouvelles cibles ont été ajoutées au parcours existant.</p> : null}
        {query.nombre_final_valide === "1" ? <p className="v2-auth-success" role="status">Le nombre final de cibles du parcours a été validé.</p> : null}
        {query.renomme === "1" ? <p className="v2-auth-success" role="status">Le nom du parcours a été mis à jour.</p> : null}
        {query.duplique === "1" ? <p className="v2-auth-success" role="status">Une copie indépendante du parcours a été créée. Les anciennes feuilles de marque et leurs résultats sont conservés.</p> : null}
        {query.ordre_modifie === "1" ? <p className="v2-auth-success" role="status">L’ordre des parcours a été mis à jour.</p> : null}
        {query.supprime === "1" ? <p className="v2-auth-success" role="status">Le parcours a été supprimé. Les autres parcours et leurs feuilles de marque ont été conservés.</p> : null}
        {query.erreur ? <p className="v2-auth-error" role="alert">{query.erreur === "validation-open" ? "Le nombre final n’a pas pu être validé. Vérifiez les impacts déjà saisis et le nombre de cibles." : query.erreur === "ajout-cibles" ? "Les nouvelles cibles n’ont pas pu être ajoutées. Vérifiez le parcours et réessayez." : query.erreur === "ordre" ? "L’ordre des parcours n’a pas pu être modifié." : query.erreur === "renommage" ? "Le nom du parcours n’a pas pu être modifié." : query.erreur === "duplication" ? "La copie du parcours n’a pas pu être créée. Vérifiez que le nombre maximal de parcours n’est pas atteint." : query.erreur === "configuration" ? "La configuration du parcours est invalide ou trop volumineuse." : query.erreur === "enregistrement" ? "Le parcours n’a pas pu être enregistré. Vérifiez les informations et réessayez." : query.erreur === "modification" ? "Modification impossible : ce parcours possède déjà des impacts enregistrés, ou sa configuration n’est plus valide. Les données existantes ont été conservées." : query.erreur === "suppression-protegee" ? "Suppression impossible : des impacts ou des feuilles de marque sont déjà associés à cette séance ou à ce parcours. Les données ont été conservées." : query.erreur === "suppression" ? "Le parcours n’a pas pu être supprimé." : "L’opération sur le parcours a échoué."}</p> : null}
        <div className="grid min-w-0 items-start gap-4 lg:grid-cols-[minmax(280px,340px)_minmax(0,1fr)]">
          <aside className="min-w-0 rounded-xl border border-slate-200 bg-white p-3 lg:sticky lg:top-4">
            <div className="mb-3 flex items-center justify-between gap-2">
              <h2 className="font-semibold">Parcours ({courses.length})</h2>
              <AddTrainingCourseButton sessionId={sessionId}/>
            </div>
            {courses.length === 0 ? <p className="text-sm text-slate-500">Aucun parcours enregistré.</p> : (
              <ol className="space-y-2">
                {courses.map((course) => (
                  <li key={course.id} className="min-w-0 rounded-lg border border-slate-200 p-3">
                    <span className="block break-words text-sm font-semibold text-slate-900">{course.course_order}. {course.course_name}</span>
                    <p className="mt-1 text-xs text-slate-500">{course.configuration_snapshot.targets.length} cible(s) · {course.configuration_snapshot.course.targetMode === "open" ? "nombre libre" : "nombre défini"}</p>
                    <div className="mt-2 grid grid-cols-3 gap-1">
                      <a href={`/v2/archer/seances/${sessionId}/parcours?modifier=${course.id}#nouveau-parcours`} className="inline-flex min-w-0 items-center justify-center rounded border border-slate-300 px-1 py-2 text-xs font-medium">Modifier</a>
                      <form action={duplicateArcherTrainingCourseAction} className="min-w-0">
                        <input type="hidden" name="session_id" value={sessionId}/>
                        <input type="hidden" name="course_id" value={course.id}/>
                        <button type="submit" className="w-full rounded border border-slate-300 px-1 py-2 text-xs font-medium">Dupliquer</button>
                      </form>
                      <form action={deleteArcherTrainingCourseAction} className="min-w-0">
                        <input type="hidden" name="session_id" value={sessionId}/>
                        <input type="hidden" name="course_id" value={course.id}/>
                        <button type="submit" className="w-full rounded border border-red-200 px-1 py-2 text-xs font-medium text-red-700">Supprimer</button>
                      </form>
                    </div>
                    {course.configuration_snapshot.course.targetMode === "open" && course.validated_target_count === null ? <a href={`/v2/archer/seances/${sessionId}/parcours?ajouter_cibles=${course.id}#nouveau-parcours`} className="mt-2 inline-flex text-xs font-medium text-blue-700 underline">Ajouter des cibles à ce parcours Open</a> : null}
                  </li>
                ))}
              </ol>
            )}
            <div className="mt-4 border-t border-slate-200 pt-4">
              <p className="text-xs leading-5 text-slate-500">Sélectionnez un parcours pour consulter sa configuration et ses cibles dans la zone principale.</p>
            </div>
            {!query.ajouter_cibles && query.creer_format !== "1" ? (
              <ArcherTrainingCourseDraftSidebar initialName={editingCourse?.course_name ?? ""} initialTargetCount={editingTargets?.length ?? 0} initialReady={Boolean(editingCourse && editingTargets?.length && (editingSnapshot?.course.targetMode !== "fixed" || editingTargets.length === editingSnapshot.course.targetCount))}/>
            ) : null}
          <div className="mt-4 border-t border-slate-200 pt-4">
              <ArcherTrainingRuleTemplateLibrary sessionId={sessionId} templates={templates} saved={query["modele-enregistre"] === "1"} deleted={query["modele-supprime"] === "1"} error={query.erreur === "bibliotheque"} />
            </div>
          </aside>
          <div id="zone-principale" className="min-w-0 space-y-4">
            {query.creer_format === "1" ? (
              <section id="nouveau-parcours" className="min-w-0 space-y-4">
                <Link className="inline-flex text-sm font-medium text-blue-700 underline" href={`/v2/archer/seances/${sessionId}/parcours`}>← Retour aux parcours</Link>
                <ArcherTrainingRuleTemplateBuilder sessionId={sessionId} templates={templates}/>
              </section>
            ) : (
              <>
            <div id="nouveau-parcours">
              {editingCourse && editingSnapshot?.rulesetSnapshot ? (
                <>
                  <Link className="mb-3 inline-flex text-sm font-medium text-blue-700 underline" href={`/v2/archer/seances/${sessionId}/parcours`}>← Annuler la modification</Link>
                  <ArcherTrainingCourseEditor
                    key={"edit-" + editingCourse.id}
                    sessionId={sessionId}
                    sessionDate={session.training_date}
                    nextOrder={editingCourse.course_order}
                    templates={templates}
                    initialPhotoUrls={photoUrls}
                    editCourse={{
                      id: editingCourse.id,
                      snapshotCourseId: editingSnapshot.course.id,
                      courseName: editingCourse.course_name,
                      courseDescription: editingSnapshot.course.description,
                      courseOrder: editingCourse.course_order,
                      targetMode: editingSnapshot.course.targetMode ?? "fixed",
                      targetCount: editingSnapshot.course.targetCount,
                      regulation: editingRegulation,
                      preset: editingPreset,
                      rulesetTemplateSnapshot: editingSnapshot.rulesetSnapshot,
                      shootingFormatId: editingFormatId,
                      scoringCategoryId: editingSnapshot.course.scoringCategoryId,
                      targets: editingTargets as TrainingCourseTargetDraft[],
                    }}
                  />
                </>
              ) : !query.ajouter_cibles ? (
                <ArcherTrainingCourseEditor
                  key={`new-${query.nouveau ?? "default"}`}
                  sessionId={sessionId}
                  sessionDate={session.training_date}
                  nextOrder={courses.reduce((maximum, course) => Math.max(maximum, course.course_order), 0) + 1}
                  templates={templates}
                  initialPhotoUrls={photoUrls}
                  clearDraft={query.enregistre === "1" || Boolean(query.nouveau)}
                />
              ) : null}
            </div>
            {courses.filter((course) => course.id === query.ajouter_cibles && course.configuration_snapshot.course.targetMode === "open" && course.validated_target_count === null).map((course) => {
          const snapshot = course.configuration_snapshot;
          const formatId = snapshot.course.shootingFormatId;
          const selectedFormat = snapshot.rulesetSnapshot?.configuration.shootingFormats?.find((format) => format.id === formatId);
          const preset = formatId === "seed-format-ifaa-animal-round" ? "animal-round"
            : formatId === "seed-format-two-shoot-ffta" ? "two-shoot-ffta"
            : formatId === "seed-format-two-shoot" ? "two-shoot-fftl"
            : snapshot.rulesetSnapshot?.federationId === "fed-ffta" ? "two-shoot-ffta"
            : selectedFormat?.scoreAggregation === "first_hit" ? "animal-round" : "two-shoot-fftl";
          const federationId = snapshot.rulesetSnapshot?.federationId;
          const regulation = federationId === "fed-ffta" ? "fed-ffta" : federationId === "fed-fftl" ? "fed-fftl" : "amical";
          if (!snapshot.rulesetSnapshot || !preset) return null;
          return (
            <>
            <Link className="mb-3 inline-flex text-sm font-medium text-blue-700 underline" href={`/v2/archer/seances/${sessionId}/parcours`}>← Annuler l’ajout de cibles</Link>
            <ArcherTrainingCourseEditor
              key={"append-" + course.id}
              sessionId={sessionId}
              sessionDate={session.training_date}
              nextOrder={course.course_order}
              appendCourse={{
                id: course.id,
                snapshotCourseId: snapshot.course.id,
                courseName: course.course_name,
                courseDescription: snapshot.course.description,
                courseOrder: course.course_order,
                targetCount: snapshot.targets.length,
                regulation,
                preset,
                rulesetTemplateSnapshot: snapshot.rulesetSnapshot,
                shootingFormatId: formatId,
                scoringCategoryId: snapshot.course.scoringCategoryId,
              }}
              templates={templates}
            />
            </>
          );
        })}
              </>
            )}
          </div>
        </div>
      </section>
    </main>
  );
}
