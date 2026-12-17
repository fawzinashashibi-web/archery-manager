
"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";

type License = {
  id?: string;
  federation: string;
  number: string;
};

type Membership = {
  id?: string;
  club: string;
  licenses: License[];
};

type Archer = {
  id: string;
  firstName: string;
  lastName: string;
  birthDate?: string;
  sex?: string;
  email?: string;
  phone?: string;
  photo?: string;
  memberships?: Membership[];
  licenses?: (License & { club?: string })[];
  createdAt?: string;
};

const demoArchers: Archer[] = [
  {
    id: "1",
    firstName: "Jean",
    lastName: "Dupont",
    sex: "Homme",
    email: "jean.dupont@example.fr",
    memberships: [
      {
        club: "Les Archers de Paris",
        licenses: [
          { federation: "FFTA", number: "123456A" },
          { federation: "FFTL", number: "987654B" },
        ],
      },
    ],
  },
  {
    id: "2",
    firstName: "Marie",
    lastName: "Martin",
    sex: "Femme",
    email: "marie.martin@example.fr",
    memberships: [
      {
        club: "Les Archers de Paris",
        licenses: [
          { federation: "FFTA", number: "234567B" },
        ],
      },
    ],
  },
  {
    id: "3",
    firstName: "Paul",
    lastName: "Bernard",
    sex: "Homme",
    email: "paul.bernard@example.fr",
    memberships: [
      {
        club: "Club des Archers du Sud",
        licenses: [
          { federation: "FFTL", number: "345678C" },
        ],
      },
    ],
  },
];

function getMemberships(archer: Archer): Membership[] {
  // Nouveau format : les adhésions sont déjà enregistrées séparément.
  if (archer.memberships) {
    return archer.memberships;
  }

  // Ancien format : on reconstitue les adhésions à partir des licences.
  const grouped = new Map<string, License[]>();

  for (const license of archer.licenses || []) {
    const club = license.club?.trim() || "Club non renseigné";

    if (!grouped.has(club)) {
      grouped.set(club, []);
    }

    grouped.get(club)!.push({
      federation: license.federation,
      number: license.number,
    });
  }

  return Array.from(grouped.entries()).map(([club, licenses]) => ({
    club,
    licenses,
  }));
}

export default function ArcherProfile() {
  const params = useParams<{ id: string }>();
  const id = params.id;

  const [archer, setArcher] = useState<Archer | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    try {
      const stored = localStorage.getItem("archers");
      const savedArchers: Archer[] = stored
        ? JSON.parse(stored)
        : [];

      const savedArcher = savedArchers.find(
        (item) => item.id === id
      );

      const demoArcher = demoArchers.find(
        (item) => item.id === id
      );

      setArcher(savedArcher || demoArcher || null);
    } catch {
      setArcher(null);
    } finally {
      setLoading(false);
    }
  }, [id]);

  if (loading) {
    return (
      <main className="min-h-screen bg-slate-100 p-6 md:p-10">
        <div className="mx-auto max-w-5xl rounded-xl bg-white p-8">
          Chargement de la fiche de l'archer...
        </div>
      </main>
    );
  }

  if (!archer) {
    return (
      <main className="min-h-screen bg-slate-100 p-6 md:p-10">
        <div className="mx-auto max-w-5xl rounded-xl bg-white p-8">
          <h1 className="text-2xl font-bold text-slate-900">
            Archer introuvable
          </h1>

          <p className="mt-3 text-slate-500">
            Impossible de retrouver cette fiche dans les données enregistrées.
          </p>

          <Link
            href="/archers"
            className="mt-6 inline-block text-amber-700 hover:underline"
          >
            ← Retour à la liste des archers
          </Link>
        </div>
      </main>
    );
  }

  const memberships = getMemberships(archer);

  const fullName = `${archer.firstName} ${archer.lastName}`;

  const totalLicenses = memberships.reduce(
    (total, membership) => total + membership.licenses.length,
    0
  );

  return (
    <main className="min-h-screen bg-slate-100 p-6 text-slate-900 md:p-10">
      <div className="mx-auto max-w-5xl">

        <Link
          href="/archers"
          className="text-sm text-amber-700 hover:underline"
        >
          ← Retour à la liste des archers
        </Link>

        {/* EN-TÊTE DE LA FICHE */}

        <section className="mt-6 rounded-2xl bg-white p-6 shadow-sm md:p-8">
          <div className="flex flex-col items-center gap-5 sm:flex-row sm:items-start">

            {archer.photo ? (
              <img
                src={archer.photo}
                alt={`Photo de ${fullName}`}
                className="h-28 w-28 rounded-full object-cover"
              />
            ) : (
              <div className="flex h-28 w-28 items-center justify-center rounded-full bg-amber-100 text-3xl font-bold text-amber-700">
                {archer.firstName.charAt(0)}
                {archer.lastName.charAt(0)}
              </div>
            )}

            <div className="text-center sm:text-left">
              <p className="text-sm font-medium text-amber-600">
                ARCHERY MANAGER
              </p>

              <h1 className="mt-2 text-3xl font-bold">
                {fullName}
              </h1>

              <p className="mt-2 text-slate-500">
                Fiche personnelle de l'archer
              </p>

              <div className="mt-4 flex flex-wrap justify-center gap-2 sm:justify-start">
                <span className="rounded-full bg-blue-50 px-3 py-1 text-sm font-medium text-blue-700">
                  {memberships.length} adhésion(s)
                </span>

                <span className="rounded-full bg-green-50 px-3 py-1 text-sm font-medium text-green-700">
                  {totalLicenses} licence(s)
                </span>

                {memberships.length === 0 && (
                  <span className="rounded-full bg-slate-100 px-3 py-1 text-sm font-medium text-slate-600">
                    Archer indépendant
                  </span>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* IDENTITÉ */}

        <section className="mt-6 rounded-2xl bg-white p-6 shadow-sm">
          <h2 className="text-xl font-semibold">
            Informations personnelles
          </h2>

          <div className="mt-5 grid grid-cols-1 gap-5 sm:grid-cols-2">
            <div>
              <p className="text-sm text-slate-500">Prénom</p>
              <p className="mt-1 font-medium">{archer.firstName}</p>
            </div>

            <div>
              <p className="text-sm text-slate-500">Nom</p>
              <p className="mt-1 font-medium">{archer.lastName}</p>
            </div>

            <div>
              <p className="text-sm text-slate-500">Date de naissance</p>
              <p className="mt-1 font-medium">
                {archer.birthDate
                  ? new Date(
                      `${archer.birthDate}T00:00:00`
                    ).toLocaleDateString("fr-FR")
                  : "Non renseignée"}
              </p>
            </div>

            <div>
              <p className="text-sm text-slate-500">Sexe</p>
              <p className="mt-1 font-medium">
                {archer.sex || "Non renseigné"}
              </p>
            </div>

            <div>
              <p className="text-sm text-slate-500">
                Adresse électronique
              </p>
              <p className="mt-1 font-medium">
                {archer.email || "Non renseignée"}
              </p>
            </div>

            <div>
              <p className="text-sm text-slate-500">Téléphone</p>
              <p className="mt-1 font-medium">
                {archer.phone || "Non renseigné"}
              </p>
            </div>
          </div>
        </section>

        {/* ADHÉSIONS ET LICENCES */}

        <section className="mt-6 rounded-2xl bg-white p-6 shadow-sm">
          <div>
            <h2 className="text-xl font-semibold">
              Adhésions et licences fédérales
            </h2>

            <p className="mt-2 text-sm text-slate-500">
              Chaque adhésion est présentée séparément avec
              les licences qui lui sont associées.
            </p>
          </div>

          {memberships.length === 0 ? (
            <div className="mt-5 rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center">
              <h3 className="font-semibold">
                Archer indépendant
              </h3>
              <p className="mt-2 text-sm text-slate-500">
                Cet archer n'a actuellement aucune adhésion
                à un club et aucune licence fédérale.
              </p>
            </div>
          ) : (
            <div className="mt-6 space-y-5">
              {memberships.map((membership, index) => (
                <div
                  key={membership.id || index}
                  className="rounded-xl border border-slate-200 p-5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <h3 className="text-lg font-semibold">
                      {membership.club}
                    </h3>

                    <span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-medium text-blue-700">
                      Adhésion {index + 1}
                    </span>
                  </div>

                  {membership.licenses.length === 0 ? (
                    <p className="mt-4 rounded-lg bg-slate-50 p-4 text-sm text-slate-600">
                      Adhésion sans licence fédérale
                      (club de loisir).
                    </p>
                  ) : (
                    <div className="mt-4 space-y-3">
                      <p className="text-sm font-medium text-slate-600">
                        Licences associées :
                      </p>

                      {membership.licenses.map((license, licenseIndex) => (
                        <div
                          key={license.id || licenseIndex}
                          className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-slate-50 p-4"
                        >
                          <div>
                            <span className="font-semibold text-slate-800">
                              {license.federation}
                            </span>

                            <p className="mt-1 text-sm text-slate-500">
                              Numéro : {license.number || "Non renseigné"}
                            </p>
                          </div>

                          <span className="rounded-full bg-green-50 px-3 py-1 text-xs font-medium text-green-700">
                            Licence {licenseIndex + 1}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>

        {/* HISTORIQUE */}

        <section className="mt-6 rounded-2xl bg-white p-6 shadow-sm">
          <h2 className="text-xl font-semibold">
            Historique
          </h2>

          <p className="mt-3 text-sm text-slate-500">
            Les entraînements, compétitions et résultats
            seront affichés ici dans les prochaines étapes.
          </p>
        </section>

      </div>
    </main>
  );
}
