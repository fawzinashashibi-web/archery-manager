export const instant = false;

import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { requireCurrentAccount } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/server";
import { listMyArcherTrainingCourses } from "@/lib/v2/archer/course-service";
import { listMyArcherTrainingSessions } from "@/lib/v2/archer/training-service";
import ArcherTrainingCourseEditor from "./course-editor";
import ArcherTrainingRuleTemplateLibrary from "./rule-template-library";
import { listMyArcherTrainingRuleTemplates } from "@/lib/v2/archer/rule-template-service";
import type { TrainingCourseTargetDraft } from "@/lib/v2/archer/training-course-draft";
import { validateArcherTrainingOpenCourseTargetCountAction, duplicateArcherTrainingCourseAction, renameArcherTrainingCourseAction, reorderArcherTrainingCoursesAction, deleteArcherTrainingCourseAction } from "./actions";

export default async function ArcherTrainingCoursesPage({
  params, searchParams,
}: {
  params: Promise<{ sessionId: string }>;
  searchParams: Promise<{ nombre_final_valide?: string; ordre_modifie?: string; renomme?: string; duplique?: string; supprime?: string; enregistre?: string; modifie?: string; modifier?: string; "cibles-ajoutees"?: string; "modele-enregistre"?: string; "modele-supprime"?: string; erreur?: string }>;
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
  const editingTargets = editingSnapshot?.targets.map((item) => {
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
              <a href="#nouveau-parcours" className="rounded-lg bg-blue-700 px-3 py-2 text-xs font-medium text-white">Ajouter</a>
            </div>
            {courses.length === 0 ? <p className="text-sm text-slate-500">Aucun parcours enregistré.</p> : (
              <ol className="space-y-2">
                {courses.map((course) => (
                  <li key={course.id} className="min-w-0 rounded-lg border border-slate-200 p-3">
                    <a href={`#parcours-${course.id}`} className="block break-words text-sm font-semibold text-slate-900 hover:underline">{course.course_order}. {course.course_name}</a>
                    <p className="mt-1 text-xs text-slate-500">{course.configuration_snapshot.targets.length} cible(s) · {course.configuration_snapshot.course.targetMode === "open" ? "nombre libre" : "nombre défini"}</p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      <a href={`/v2/archer/seances/${sessionId}/parcours?modifier=${course.id}#nouveau-parcours`} className="rounded border border-slate-300 px-2 py-1 text-xs font-medium">Modifier</a>
                      {session.training_mode === "individual" ? <form action={duplicateArcherTrainingCourseAction}>
                        <input type="hidden" name="session_id" value={sessionId}/>
                        <input type="hidden" name="course_id" value={course.id}/>
                        <button type="submit" className="rounded border border-slate-300 px-2 py-1 text-xs font-medium">Dupliquer</button>
                      </form> : null}
                      <form action={deleteArcherTrainingCourseAction}>
                        <input type="hidden" name="session_id" value={sessionId}/>
                        <input type="hidden" name="course_id" value={course.id}/>
                        <button type="submit" className="rounded border border-red-200 px-2 py-1 text-xs font-medium text-red-700">Supprimer</button>
                      </form>
                    </div>
                  </li>
                ))}
              </ol>
            )}
            <div className="mt-4 border-t border-slate-200 pt-4">
              <p className="text-xs leading-5 text-slate-500">Sélectionnez un parcours pour consulter sa configuration et ses cibles dans la zone principale.</p>
            </div>
            <div className="mt-4 border-t border-slate-200 pt-4">
              </div>
          </aside>
          <div className="min-w-0 space-y-4">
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
              ) : (
                <ArcherTrainingCourseEditor
                  sessionId={sessionId}
                  sessionDate={session.training_date}
                  nextOrder={courses.reduce((maximum, course) => Math.max(maximum, course.course_order), 0) + 1}
                  templates={templates}
                  initialPhotoUrls={photoUrls}
                  clearDraft={query.enregistre === "1"}
                />
              )}
            </div>
            <ArcherTrainingRuleTemplateLibrary sessionId={sessionId} templates={templates} saved={query["modele-enregistre"] === "1"} deleted={query["modele-supprime"] === "1"} error={query.erreur === "bibliotheque"} />
            {courses.filter((course) => course.configuration_snapshot.course.targetMode === "open" && course.validated_target_count === null).map((course) => {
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
          );
        })}
          </div>
        </div>
        {courses.length === 0 ? (
          <div className="v2-org-empty">
            <h2>Aucun parcours configuré</h2>
            <p>La séance existe, mais sa composition de cibles n’a pas encore été définie.</p>
            <p>Commencez par ajouter un parcours, choisissez son règlement et son format, puis renseignez chaque cible et ses éventuels composants.</p>
          </div>
        ) : (
          <div className="v2-org-list">
            {courses.map((course, index) => {
              const snapshot = course.configuration_snapshot;
              const ruleset = snapshot.rulesetSnapshot?.configuration;
              const format = ruleset?.shootingFormats?.find((item) => item.id === snapshot.course.shootingFormatId);
              const categoryId = snapshot.course.scoringCategoryId;
              return (
                <article className="v2-org-card" id={`parcours-${course.id}`} key={course.id}>
                  <div className="mb-2 flex flex-wrap gap-2">
                    <form action={reorderArcherTrainingCoursesAction}>
                      <input type="hidden" name="session_id" value={sessionId}/>
                      <input type="hidden" name="course_ids" value={JSON.stringify(courses.map((item) => item.id).map((id, position, ids) => position === index && index > 0 ? ids[index - 1] : position === index - 1 ? ids[index] : id))}/>
                      <button type="submit" disabled={index === 0} className="rounded-lg border border-slate-300 px-3 py-1 text-sm disabled:opacity-40" aria-label="Monter le parcours">↑ Monter</button>
                    </form>
                    <form action={reorderArcherTrainingCoursesAction}>
                      <input type="hidden" name="session_id" value={sessionId}/>
                      <input type="hidden" name="course_ids" value={JSON.stringify(courses.map((item) => item.id).map((id, position, ids) => position === index && index < ids.length - 1 ? ids[index + 1] : position === index + 1 ? ids[index] : id))}/>
                      <button type="submit" disabled={index === courses.length - 1} className="rounded-lg border border-slate-300 px-3 py-1 text-sm disabled:opacity-40" aria-label="Descendre le parcours">↓ Descendre</button>
                    </form>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2>{course.course_order}. {course.course_name}</h2>

                  </div>
                  <p>{snapshot.targets.length} cible(s) configurée(s) · {snapshot.course.targetMode === "open" ? "parcours libre (Open)" : `${snapshot.course.targetCount ?? snapshot.targets.length} cible(s) prévues`}</p>
                  {snapshot.course.description ? <p className="mt-1 text-sm text-slate-600">{snapshot.course.description}</p> : null}
                  {session.training_mode === "individual" ? (
                    <form action={duplicateArcherTrainingCourseAction} className="mt-2 flex flex-wrap items-end gap-2">
                      <input type="hidden" name="session_id" value={sessionId}/>
                      <input type="hidden" name="course_id" value={course.id}/>
                      <button type="submit" className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium">Dupliquer ce parcours</button>
                    </form>
                  ) : null}
                  <form id={`modifier-${course.id}`} action={renameArcherTrainingCourseAction} className="mt-2 flex flex-wrap items-end gap-2">
                    <input type="hidden" name="session_id" value={sessionId}/>
                    <input type="hidden" name="course_id" value={course.id}/>
                    <label className="min-w-0 flex-1 space-y-1 text-xs font-medium text-slate-600">
                      Renommer ce parcours
                      <input name="course_name" type="text" required minLength={1} maxLength={160} defaultValue={course.course_name} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"/>
                    </label>
                    <button type="submit" className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium">Enregistrer le nom</button>
                  </form>
                  {snapshot.course.targetMode === "open" ? (
                    course.validated_target_count ? (
                      <p className="mt-2 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-900">
                        Nombre final validé : <strong>{course.validated_target_count} cible(s)</strong>
                        {course.target_count_validated_at ? ` · validé le ${new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium", timeStyle: "short" }).format(new Date(course.target_count_validated_at))}` : ""}
                      </p>
                    ) : (
                      <form action={validateArcherTrainingOpenCourseTargetCountAction} className="mt-3 flex flex-wrap items-end gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3">
                        <input type="hidden" name="session_id" value={sessionId}/>
                        <input type="hidden" name="course_id" value={course.id}/>
                        <label className="min-w-0 flex-1 space-y-1 text-sm font-medium">
                          Nombre final de cibles effectivement tirées
                          <input name="target_count" type="number" min={1} max={snapshot.targets.length} required className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2" placeholder="Nombre final"/>
                        </label>
                        <button type="submit" className="rounded-lg bg-blue-700 px-3 py-2 text-sm font-medium text-white">Valider le nombre final</button>
                      </form>
                    )
                  ) : null}
                  <ol className="space-y-3">
                    {snapshot.targets.map((item) => {
                      const targetTypeIds = new Set(item.target.kind === "simple"
                        ? [item.target.targetTypeId]
                        : item.components.map((component) => component.component.targetTypeId));
                      const scoringZones = ruleset?.targetZones.filter((zone) =>
                        targetTypeIds.has(zone.targetTypeId)
                      ) ?? [];
                      const shooting = item.shootingConfigurations.find((entry) => entry.configuration.shootingFormatId === snapshot.course.shootingFormatId)?.configuration;
                      return (
                        <li key={item.target.id} className="rounded-lg border border-slate-200 p-3">
                          <strong>Cible {item.target.number} — {item.target.name || (item.target.kind === "composite" ? "Cible composée" : "Cible simple")}</strong>
                          {item.target.photoPath && photoUrls[item.target.photoPath] ? <img src={photoUrls[item.target.photoPath]} alt={"Photo de la cible " + item.target.number} className="mt-2 h-36 w-full rounded-lg bg-slate-50 object-contain" /> : null}
                          {item.positions.length > 0 ? <p className="mt-1 text-sm">Voies : {item.positions.sort((a, b) => a.order - b.order).map((position) => position.code).join(" · ")}</p> : null}
                          {item.components.length > 0 ? (
                            <ul className="mt-2 space-y-1 text-sm">
                              {item.components.map((component) => {
                                const links = item.componentPositions.filter((link) => link.targetComponentId === component.component.id);
                                return (
                                  <li key={component.component.id}>
                                    {component.component.name || `Composant ${component.component.order}`}
                                    {component.component.photoPath && photoUrls[component.component.photoPath] ? <img src={photoUrls[component.component.photoPath]} alt={"Photo du composant " + component.component.order} className="mt-1 h-24 w-full rounded bg-slate-50 object-contain" /> : null}
                                    {links.length > 0 ? ` — ${links.map((link) => {
                                      const position = item.positions.find((entry) => entry.id === link.targetPositionId);
                                      return `${position?.code ?? "Voie inconnue"}${link.arrowsAllowed ? ` · ${link.arrowsAllowed} flèche(s)` : ""}`;
                                    }).join(", ")}` : ""}
                                  </li>
                                );
                              })}
                            </ul>
                          ) : null}
                          {shooting ? (
                            <p className="mt-2 text-xs text-slate-600">
                              {shooting.arrowsAllowed ? `${shooting.arrowsAllowed} flèche(s) par unité · ` : ""}
                              {shooting.stopAfterScoringHit === undefined ? "Arrêt selon le format" : shooting.stopAfterScoringHit ? "Arrêt après impact marquant" : "Pas d’arrêt après impact marquant"}
                              {" · "}{shooting.scoreAggregation ?? format?.scoreAggregation ?? "Calcul selon le format"}
                              {shooting.spotCounting?.enabled !== undefined ? ` · Spots ${shooting.spotCounting.enabled ? "comptés" : "non comptés"}` : ""}
                              {shooting.spotCounting?.maxPerComponent ? ` · Maximum ${shooting.spotCounting.maxPerComponent} par composant` : ""}
                            </p>
                          ) : null}
                          {scoringZones.length > 0 ? (
                            <div className="mt-3 border-t border-slate-100 pt-2">
                              <p className="text-xs font-semibold text-slate-700">Zones et points du référentiel</p>
                              <ul className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
                                {scoringZones.map((zone) => {
                                  const rule = ruleset?.scoringRules.find((entry) =>
                                    entry.targetZoneId === zone.id && (!categoryId || entry.categoryId === categoryId)
                                  );
                                  const overrides = (format?.arrowScoringOverrides ?? []).filter((entry) => entry.targetZoneId === zone.id);
                                  return (
                                    <li key={zone.id ?? zone.code}>
                                      {zone.name} : {zone.isSpot ? "spot compté séparément" : rule ? `${rule.points} pts` : "non scorée"}
                                      {overrides.length > 0 ? ` · ${overrides.map((entry) => `flèche ${entry.shotNumber} : ${entry.points} pts`).join(", ")}` : ""}
                                    </li>
                                  );
                                })}
                              </ul>
                            </div>
                          ) : null}
                        </li>
                      );
                    })}
                  </ol>
                  <p className="mt-3">Règlement : {snapshot.rulesetSnapshot?.rulesetName ?? "non renseigné"} · Format : {format?.name ?? "non renseigné"}</p>
                  <p className="text-sm">Instantané créé le {new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium", timeStyle: "short" }).format(new Date(course.created_at))}.</p>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </main>
  );
}
