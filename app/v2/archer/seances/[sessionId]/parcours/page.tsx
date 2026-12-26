export const instant = false;

import Link from "next/link";
import { notFound } from "next/navigation";
import { requireCurrentAccount } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/server";
import { listMyArcherTrainingCourses } from "@/lib/v2/archer/course-service";
import { listMyArcherTrainingSessions } from "@/lib/v2/archer/training-service";
import ArcherTrainingCourseEditor from "./course-editor";

export default async function ArcherTrainingCoursesPage({
  params,
}: {
  params: Promise<{ sessionId: string }>;
}) {
  await requireCurrentAccount();
  const { sessionId } = await params;
  const supabase = await createClient();
  const sessions = await listMyArcherTrainingSessions(supabase);
  const session = sessions.find((item) => item.id === sessionId);
  if (!session) notFound();

  const courses = await listMyArcherTrainingCourses(supabase, sessionId);
  return (
    <main className="v2-shell v2-auth-shell">
      <section className="v2-auth-card v2-account-card" aria-labelledby="training-courses-title">
        <Link className="v2-auth-brand" href="/v2/archer">← Retour à mon espace Archer</Link>
        <p className="v2-eyebrow">ESPACE ARCHER · ENTRAÎNEMENT PERSONNEL</p>
        <h1 id="training-courses-title">Parcours de la séance</h1>
        <p className="v2-auth-intro">{session.title} · {new Intl.DateTimeFormat("fr-FR", { dateStyle: "long", timeZone: "UTC" }).format(new Date(session.training_date + "T12:00:00Z"))}</p>
        <p>Chaque parcours est enregistré comme une configuration propre à cette séance. Une modification ultérieure d’un autre entraînement ne doit pas modifier cet instantané.</p>
        <ArcherTrainingCourseEditor
          sessionId={sessionId}
          sessionDate={session.training_date}
          nextOrder={courses.reduce((maximum, course) => Math.max(maximum, course.course_order), 0) + 1}
        />
        {courses.length === 0 ? (
          <div className="v2-org-empty">
            <h2>Aucun parcours configuré</h2>
            <p>La séance existe, mais sa composition de cibles n’a pas encore été définie.</p>
            <p>La prochaine étape de ce module est l’éditeur de parcours V1 adapté à V2 : nombre fixe ou parcours libre, cibles simples ou composées, composants et règles de tir figées pour cette séance.</p>
          </div>
        ) : (
          <div className="v2-org-list">
            {courses.map((course) => (
              <article className="v2-org-card" key={course.id}>
                <h2>{course.course_order}. {course.course_name}</h2>
                <p>{course.configuration_snapshot.targets.length} cible(s) dans cet instantané.</p>
                <ol>
                  {course.configuration_snapshot.targets.map((item) => (
                    <li key={item.target.id}>
                      Cible {item.target.number} — {item.target.name || (item.target.kind === "composite" ? "Cible composée" : "Cible simple")}
                      {item.components.length > 0 ? (
                        <ul>{item.components.map((component) => (
                          <li key={component.component.id}>{component.component.name || `Composant ${component.component.order}`}</li>
                        ))}</ul>
                      ) : null}
                    </li>
                  ))}
                </ol>
                <p>Format : {course.configuration_snapshot.rulesetSnapshot?.configuration.shootingFormats?.find((format) => format.id === course.configuration_snapshot.course.shootingFormatId)?.name ?? "non renseigné"}</p>
                <p className="text-sm">Instantané créé le {new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium", timeStyle: "short" }).format(new Date(course.created_at))}.</p>
              </article>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
