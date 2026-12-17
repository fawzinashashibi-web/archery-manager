
"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

type License = {
  id?: string;
  federation: string;
  number: string;
  club?: string;
};

type Membership = {
  id?: string;
  club: string;
  licenses: License[];
};

type SavedArcher = {
  id: string;
  firstName: string;
  lastName: string;
  birthDate?: string;
  sex?: string;
  email?: string;
  phone?: string;
  memberships?: Membership[];
  licenses?: License[];
  photo?: string;
};

type Archer = {
  id: string;
  name: string;
  license: string;
  club: string;
  bow: string;
  status: string;
};

const demoArchers: Archer[] = [
  {
    id: "1",
    name: "Jean Dupont",
    license: "FFTA — 123456A | FFTL — 987654B",
    club: "Les Archers de Paris",
    bow: "Arc classique",
    status: "Actif",
  },
  {
    id: "2",
    name: "Marie Martin",
    license: "FFTA — 234567B",
    club: "Les Archers de Paris",
    bow: "Arc à poulies",
    status: "Actif",
  },
  {
    id: "3",
    name: "Paul Bernard",
    license: "FFTL — 345678C",
    club: "Club des Archers du Sud",
    bow: "Arc traditionnel",
    status: "Actif",
  },
];

function normalize(value?: string) {
  return (value || "").trim().toLowerCase();
}

function getArcherKey(archer: SavedArcher) {
  const email = normalize(archer.email);

  if (email) {
    return `email:${email}`;
  }

  return [
    "identity",
    normalize(archer.firstName),
    normalize(archer.lastName),
    normalize(archer.birthDate),
    normalize(archer.sex),
  ].join(":");
}

function mergeArchers(archers: SavedArcher[]): SavedArcher[] {
  const grouped = new Map<string, SavedArcher>();

  for (const archer of archers) {
    const key = getArcherKey(archer);
    const existing = grouped.get(key);

    if (!existing) {
      grouped.set(key, {
        ...archer,
        memberships: [],
        licenses: [],
      });
    } else {
      const current = grouped.get(key)!;

      current.email = current.email || archer.email;
      current.phone = current.phone || archer.phone;
      current.photo = current.photo || archer.photo;
    }

    const target = grouped.get(key)!;

    // Fusion des adhésions enregistrées dans memberships.
    for (const membership of archer.memberships || []) {
      const clubName = membership.club?.trim();

      if (!clubName) continue;

      let existingMembership = target.memberships!.find(
        (item) => normalize(item.club) === normalize(clubName)
      );

      if (!existingMembership) {
        existingMembership = {
          id: membership.id,
          club: clubName,
          licenses: [],
        };

        target.memberships!.push(existingMembership);
      }

      for (const license of membership.licenses || []) {
        const alreadyExists = existingMembership.licenses.some(
          (item) =>
            normalize(item.federation) === normalize(license.federation) &&
            normalize(item.number) === normalize(license.number)
        );

        if (!alreadyExists) {
          existingMembership.licenses.push(license);
        }
      }
    }

    // Récupération des anciennes licences enregistrées à plat.
    // Elles sont replacées dans l'adhésion correspondant à leur club.
    for (const license of archer.licenses || []) {
      const clubName = license.club?.trim();

      if (!clubName) continue;

      let existingMembership = target.memberships!.find(
        (item) => normalize(item.club) === normalize(clubName)
      );

      if (!existingMembership) {
        existingMembership = {
          club: clubName,
          licenses: [],
        };

        target.memberships!.push(existingMembership);
      }

      const alreadyExists = existingMembership.licenses.some(
        (item) =>
          normalize(item.federation) === normalize(license.federation) &&
          normalize(item.number) === normalize(license.number)
      );

      if (!alreadyExists) {
        existingMembership.licenses.push(license);
      }
    }
  }

  // On reconstruit également l'ancienne liste de licences à plat
  // pour conserver la compatibilité avec les autres pages.
  return Array.from(grouped.values()).map((archer) => ({
    ...archer,
    licenses: (archer.memberships || []).flatMap((membership) =>
      membership.licenses.map((license) => ({
        ...license,
        club: membership.club,
      }))
    ),
  }));
}

export default function ArchersPage() {
  const [savedArchers, setSavedArchers] = useState<SavedArcher[]>([]);
  const [search, setSearch] = useState("");

  useEffect(() => {
    function loadArchers() {
      try {
        const stored = localStorage.getItem("archers");
        const parsed: SavedArcher[] = stored ? JSON.parse(stored) : [];

        const mergedArchers = mergeArchers(parsed);

        // Enregistre les adhésions fusionnées pour que
        // les fiches individuelles retrouvent toutes les affiliations.
        localStorage.setItem("archers", JSON.stringify(mergedArchers));

        setSavedArchers(mergedArchers);
      } catch (error) {
        console.error("Erreur lors du chargement des archers :", error);
        setSavedArchers([]);
      }
    }

    loadArchers();

    window.addEventListener("focus", loadArchers);

    return () => {
      window.removeEventListener("focus", loadArchers);
    };
  }, []);

  const newArchers: Archer[] = savedArchers.map((archer) => {
    const allLicenses = (archer.memberships || []).flatMap(
      (membership) => membership.licenses || []
    );

    const licenses =
      allLicenses.length > 0
        ? allLicenses
            .map(
              (license) =>
                `${license.federation} — ${license.number || "Sans numéro"}`
            )
            .join(" | ")
        : "Aucune licence";

    const clubs =
      (archer.memberships || [])
        .map((membership) => membership.club?.trim())
        .filter((club): club is string => Boolean(club))
        .join(" | ") || "Indépendant";

    return {
      id: archer.id,
      name: `${archer.firstName} ${archer.lastName}`,
      license: licenses,
      club: clubs,
      bow: "Non renseigné",
      status: "Actif",
    };
  });

  const allArchers = [...demoArchers, ...newArchers];

  const filteredArchers = allArchers.filter((archer) => {
    const query = search.toLowerCase();

    return (
      archer.name.toLowerCase().includes(query) ||
      archer.license.toLowerCase().includes(query) ||
      archer.club.toLowerCase().includes(query)
    );
  });

  const federations = new Set(
    newArchers.flatMap((archer) =>
      archer.license
        .split(" | ")
        .map((license) => license.split(" — ")[0])
        .filter((federation) => federation !== "Aucune licence")
    )
  );

  return (
    <main className="min-h-screen bg-slate-50 p-6 md:p-10">
      <div className="mx-auto max-w-7xl">
        <div className="mb-8 flex flex-col justify-between gap-4 md:flex-row md:items-center">
          <div>
            <Link
              href="/"
              className="mb-3 inline-block text-sm text-slate-500 hover:text-blue-700"
            >
              ← Retour au tableau de bord
            </Link>

            <h1 className="text-3xl font-bold text-slate-900">
              Gestion des archers
            </h1>

            <p className="mt-2 text-slate-500">
              Consultez et gérez les archers enregistrés.
            </p>
          </div>

          <Link
            href="/archers/nouveau"
            className="inline-flex items-center justify-center rounded-xl bg-blue-700 px-5 py-3 font-semibold text-white shadow-sm transition hover:bg-blue-800"
          >
            + Ajouter un archer
          </Link>
        </div>

        <div className="mb-8 grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <p className="text-sm text-slate-500">Total des archers</p>
            <p className="mt-2 text-3xl font-bold text-slate-900">
              {allArchers.length}
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <p className="text-sm text-slate-500">Archers actifs</p>
            <p className="mt-2 text-3xl font-bold text-green-600">
              {allArchers.filter((archer) => archer.status === "Actif").length}
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <p className="text-sm text-slate-500">
              Fédérations représentées
            </p>
            <p className="mt-2 text-3xl font-bold text-blue-700">
              {federations.size}
            </p>
          </div>
        </div>

        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-col gap-4 border-b border-slate-200 p-5 sm:flex-row sm:items-center sm:justify-between">
            <h2 className="text-lg font-semibold text-slate-900">
              Liste des archers
            </h2>

            <input
              type="search"
              placeholder="Rechercher un archer, une licence, un club..."
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              className="w-full rounded-xl border border-slate-300 px-4 py-2 text-sm outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100 sm:max-w-md"
            />
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-5 py-4 font-semibold">Archer</th>
                  <th className="px-5 py-4 font-semibold">Licence(s)</th>
                  <th className="px-5 py-4 font-semibold">Club(s)</th>
                  <th className="px-5 py-4 font-semibold">Type d'arc</th>
                  <th className="px-5 py-4 font-semibold">Statut</th>
                </tr>
              </thead>

              <tbody className="divide-y divide-slate-100">
                {filteredArchers.map((archer) => (
                  <tr
                    key={archer.id}
                    className="transition hover:bg-slate-50"
                  >
                    <td className="whitespace-nowrap px-5 py-4 font-medium text-blue-700">
                      <Link
                        href={`/archers/${archer.id}`}
                        className="hover:underline"
                      >
                        {archer.name}
                      </Link>
                    </td>

                    <td className="px-5 py-4 text-slate-600">
                      {archer.license}
                    </td>

                    <td className="px-5 py-4 text-slate-600">
                      {archer.club}
                    </td>

                    <td className="px-5 py-4 text-slate-600">
                      {archer.bow}
                    </td>

                    <td className="px-5 py-4">
                      <span className="inline-flex rounded-full bg-green-50 px-3 py-1 text-xs font-medium text-green-700">
                        {archer.status}
                      </span>
                    </td>
                  </tr>
                ))}

                {filteredArchers.length === 0 && (
                  <tr>
                    <td
                      colSpan={5}
                      className="px-5 py-10 text-center text-slate-500"
                    >
                      Aucun archer ne correspond à votre recherche.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <div className="border-t border-slate-200 px-5 py-4 text-sm text-slate-500">
            {filteredArchers.length} archer(s) affiché(s)
          </div>
        </section>
      </div>
    </main>
  );
}
