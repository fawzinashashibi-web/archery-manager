
import Link from "next/link";

const stats = [
  { label: "Archers", value: "24", icon: "👥" },
  { label: "Entraînements", value: "8", icon: "🏹" },
  { label: "Compétitions", value: "3", icon: "🏆" },
  { label: "Scores enregistrés", value: "156", icon: "🎯" },
];

const menu = [
  { label: "Tableau de bord", href: "/" },
  { label: "Archers", href: "/archers" },
  { label: "Organisations", href: "/organisations" },
  { label: "Activités", href: "/activites" },
  {
    label: "Entraînement",
    href: "/entrainement/nouvelle-feuille",
  },
  { label: "Résultats et classements", href: "/activites" },
  { label: "Statistiques", href: "/activites" },
];

export default function Home() {
  return (
    <div className="min-h-screen bg-slate-100 text-slate-900">
      <aside className="bg-slate-900 p-6 text-white">
        <h1 className="text-2xl font-bold">
          🏹 ARCHERY MANAGER
        </h1>

        <p className="mt-2 text-sm text-slate-300">
          Gestion du tir à l'arc
        </p>

        <nav className="mt-6 flex flex-wrap gap-3">
          {menu.map((item, index) => (
            <Link
              key={item.label}
              href={item.href}
              className={`rounded-lg px-3 py-2 text-sm ${
                index === 0
                  ? "bg-amber-500 font-semibold text-slate-950"
                  : "bg-slate-800 text-slate-200 hover:bg-slate-700"
              }`}
            >
              {item.label}
            </Link>
          ))}
        </nav>
      </aside>

      <main className="mx-auto max-w-6xl p-6 md:p-10">
        <h2 className="text-3xl font-bold">
          Tableau de bord
        </h2>

        <p className="mt-2 text-slate-500">
          Bienvenue dans votre espace de gestion.
        </p>

        <section className="mt-8 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {stats.map((stat) => (
            <div
              key={stat.label}
              className="rounded-xl bg-white p-6 shadow-sm"
            >
              <div className="text-3xl">{stat.icon}</div>

              <p className="mt-4 text-3xl font-bold">
                {stat.value}
              </p>

              <p className="mt-1 text-sm text-slate-500">
                {stat.label}
              </p>
            </div>
          ))}
        </section>

        <section className="mt-8 rounded-xl bg-white p-6 shadow-sm">
          <h3 className="text-xl font-semibold">
            Activité récente
          </h3>

          <p className="mt-3 text-slate-500">
            Aucune activité enregistrée pour le moment.
          </p>
        </section>
      </main>
    </div>
  );
}
