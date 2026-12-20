import { Suspense } from "react";
import Link from "next/link";

type ActivityPageProps = {
  params: Promise<{ id: string }>;
};

type ActivitySection = {
  title: string;
  description: string;
  href?: string;
  available: boolean;
};

export default function ActivityDetailPage({ params }: ActivityPageProps) {
  return (
    <Suspense
      fallback={
        <main className="mx-auto max-w-5xl space-y-6 p-6">
          <p className="text-sm text-gray-500">Chargement de l’activité…</p>
        </main>
      }
    >
      <ActivityDetailContent params={params} />
    </Suspense>
  );
}

async function ActivityDetailContent({ params }: ActivityPageProps) {
  const { id } = await params;

  const sections: ActivitySection[] = [
    {
      title: "Participants",
      description: "Gérer les archers inscrits à cette activité.",
      href: `/activites/${id}/participants`,
      available: true,
    },
    {
      title: "Parcours et cibles",
      description: "Créer les parcours et définir leurs cibles.",
      href: `/activites/${id}/parcours`,
      available: true,
    },
    {
      title: "Pelotons",
      description: "Organiser les archers en pelotons.",
      available: false,
    },
    {
      title: "Feuilles de marque",
      description:
        "Préparer les feuilles de marque individuelles pour chaque archer et chaque parcours.",
      href: `/activites/${id}/feuilles-de-marque`,
      available: true,
    },
    {
      title: "Résultats et classements",
      description: "Consulter les scores et les classements de l'activité.",
      available: false,
    },
  ];

  return (
    <main className="mx-auto max-w-5xl space-y-6 p-6">
      <div>
        <Link
          href="/activites"
          className="text-sm text-blue-700 hover:underline"
        >
          ← Retour aux activités
        </Link>

        <h1 className="mt-3 text-2xl font-bold text-gray-900">
          Gestion de l'activité
        </h1>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        {sections.map((section) => (
          <section
            key={section.title}
            className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm"
          >
            <h2 className="text-lg font-semibold text-gray-900">
              {section.title}
            </h2>

            <p className="mt-2 text-sm text-gray-600">
              {section.description}
            </p>

            {section.available && section.href ? (
              <Link
                href={section.href}
                className="mt-4 inline-block text-sm font-medium text-blue-700 hover:underline"
              >
                Accéder →
              </Link>
            ) : (
              <span className="mt-4 inline-block text-sm text-gray-400">
                Fonctionnalité à venir
              </span>
            )}
          </section>
        ))}
      </div>
    </main>
  );
}
