
import Link from "next/link";

type ActivityPageProps = {
  params: Promise<{
    id: string;
  }>;
};

type ActivitySection = {
  title: string;
  description: string;
  href?: string;
  available: boolean;
};

export default async function ActivityDetailPage({
  params,
}: ActivityPageProps) {
  const { id } = await params;

  const sections: ActivitySection[] = [
    {
      title: "Participants",
      description:
        "Gérer les archers inscrits à cette activité, leur présence et leur participation.",
      href: `/activites/${id}/participants`,
      available: true,
    },
    {
      title: "Parcours et cibles",
      description:
        "Créer les parcours de l’activité et définir les cibles qui les composent.",
      href: `/activites/${id}/parcours`,
      available: true,
    },
    {
      title: "Pelotons",
      description: "Constituer et gérer les pelotons de l’activité.",
      available: false,
    },
    {
      title: "Feuilles de marque",
      description:
        "Consulter et gérer les feuilles de marque individuelles des archers.",
      available: false,
    },
    {
      title: "Résultats et classements",
      description:
        "Consulter les résultats et les classements de l’activité.",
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
          Détail de l’activité
        </h1>

        <p className="mt-1 text-sm text-gray-500">
          Identifiant : {id}
        </p>
      </div>

      <section className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
        <h2 className="text-lg font-semibold text-gray-900">
          Gestion de l’activité
        </h2>

        <p className="mt-1 text-sm text-gray-600">
          Accédez aux différentes fonctionnalités de cette activité.
        </p>

        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          {sections.map((section) => (
            <div
              key={section.title}
              className="rounded-lg border border-gray-200 p-4"
            >
              <h3 className="font-semibold text-gray-900">
                {section.title}
              </h3>

              <p className="mt-2 text-sm text-gray-600">
                {section.description}
              </p>

              {section.available && section.href ? (
                <Link
                  href={section.href}
                  className="mt-4 inline-block text-sm font-medium text-blue-700 hover:underline"
                >
                  Accéder à cette rubrique →
                </Link>
              ) : (
                <p className="mt-4 text-xs text-gray-500">
                  Fonctionnalité à développer
                </p>
              )}
            </div>
          ))}
        </div>
      </section>
    </main>
  );
}
