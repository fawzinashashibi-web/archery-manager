
"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";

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

type ArchivedArcher = {
  id: string;
  firstName: string;
  lastName: string;
  birthDate?: string;
  sex?: string;
  email?: string;
  phone?: string;
  memberships: Membership[];
  archivedAt: string;
  reason: string;
  reasonDetail?: string;
  expectedReturnDate?: string;
};

function formatDate(value?: string) {
  if (!value) return "Non renseignée";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return value;

  return date.toLocaleDateString("fr-FR");
}

function getReasonLabel(archer: ArchivedArcher) {
  if (archer.reasonDetail) {
    return `${archer.reason} — ${archer.reasonDetail}`;
  }

  return archer.reason || "Non précisé";
}

export default function ArcherArchivesPage() {
  const router = useRouter();

  const [archivedArchers, setArchivedArchers] = useState<ArchivedArcher[]>([]);
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    function loadArchives() {
      try {
        const stored = localStorage.getItem("archivedArchers");
        const parsed = stored ? JSON.parse(stored) : [];

        if (Array.isArray(parsed)) {
          setArchivedArchers(parsed);
        } else {
          setArchivedArchers([]);
        }
      } catch (error) {
        console.error("Erreur lors du chargement des archives :", error);
        setArchivedArchers([]);
      } finally {
        setLoading(false);
      }
    }

    loadArchives();
  }, []);

  const filteredArchers = useMemo(() => {
    const query = search.trim().toLowerCase();

    if (!query) return archivedArchers;

    return archivedArchers.filter((archer) => {
      const memberships = archer.memberships || [];

      const searchableText = [
        archer.firstName,
        archer.lastName,
        archer.reason,
        archer.reasonDetail,
        archer.email,
        archer.phone,
        ...memberships.map((membership) => membership.club),
        ...memberships.flatMap((membership) =>
          (membership.licenses || []).flatMap((license) => [
            license.number,
            license.federation,
          ])
        ),
      ]
        .join(" ")
        .toLowerCase();

      return searchableText.includes(query);
    });
  }, [archivedArchers, search]);

  function createNewArcherFromArchive(archer: ArchivedArcher) {
    const confirmed = window.confirm(
      [
        `Créer une nouvelle fiche pour ${archer.firstName} ${archer.lastName} ?`,
        "",
        "Les informations personnelles et les anciennes affiliations seront proposées dans le formulaire.",
        "",
        "Les anciennes licences ne seront pas considérées comme actives : elles devront être vérifiées et actualisées.",
        "",
        "L'archive originale sera conservée."
      ].join("\n")
    );

    if (!confirmed) return;

    try {
      const draft = {
        source: "archive",
        archiveId: archer.id,
        firstName: archer.firstName,
        lastName: archer.lastName,
        birthDate: archer.birthDate || "",
        sex: archer.sex || "",
        email: archer.email || "",
        phone: archer.phone || "",
        previousMemberships: (archer.memberships || []).map(
          (membership) => ({
            id: membership.id,
            club: membership.club,
            licenses: (membership.licenses || []).map((license) => ({
              ...license,
            })),
          })
        ),
        archivedAt: archer.archivedAt,
        archiveReason: archer.reason,
        archiveReasonDetail: archer.reasonDetail || "",
      };

      localStorage.setItem(
        "archerDraftFromArchive",
        JSON.stringify(draft)
      );

      router.push("/archers/nouveau?source=archive");
    } catch (error) {
      console.error(
        "Erreur lors de la préparation de la nouvelle fiche :",
        error
      );

      alert(
        "Impossible de préparer la nouvelle fiche. Vérifiez le stockage local avant de recommencer."
      );
    }
  }

  return (
    <main className="min-h-screen bg-slate-50 p-6 md:p-10">
      <div className="mx-auto max-w-7xl">
        <div className="mb-8">
          <Link
            href="/archers"
            className="mb-3 inline-block text-sm text-slate-500 hover:text-blue-700"
          >
            ← Retour à la gestion des archers
          </Link>

          <h1 className="text-3xl font-bold text-slate-900">
            Archives des archers
          </h1>

          <p className="mt-2 text-slate-500">
            Consultez les anciens archers et leurs dernières affiliations et
            licences connues.
          </p>
        </div>

        <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <p className="text-sm text-slate-500">Archers archivés</p>
            <p className="mt-2 text-3xl font-bold text-slate-900">
              {archivedArchers.length}
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <p className="text-sm text-slate-500">
              Résultats de la recherche
            </p>
            <p className="mt-2 text-3xl font-bold text-blue-700">
              {filteredArchers.length}
            </p>
          </div>
        </div>

        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="border-b border-slate-200 p-5">
            <h2 className="mb-4 text-lg font-semibold text-slate-900">
              Liste des anciens archers
            </h2>

            <input
              type="search"
              placeholder="Rechercher un nom, un club, une licence ou une fédération..."
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              className="w-full rounded-xl border border-slate-300 px-4 py-3 text-sm outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
            />
          </div>

          {loading ? (
            <p className="p-8 text-center text-slate-500">
              Chargement des archives...
            </p>
          ) : filteredArchers.length === 0 ? (
            <div className="p-10 text-center">
              <p className="font-medium text-slate-700">
                {archivedArchers.length === 0
                  ? "Aucun archer n'est actuellement archivé."
                  : "Aucun archer ne correspond à votre recherche."}
              </p>

              <p className="mt-2 text-sm text-slate-500">
                Les archers archivés apparaîtront ici.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {filteredArchers.map((archer) => {
                const isSelected = selectedId === archer.id;
                const isTemporary =
                  archer.reason === "Interruption temporaire";

                return (
                  <div key={archer.id} className="p-5">
                    <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
                      <div>
                        <h3 className="font-semibold text-slate-900">
                          {archer.firstName} {archer.lastName}
                        </h3>

                        <p className="mt-1 text-sm text-slate-500">
                          Date de sortie : {formatDate(archer.archivedAt)}
                        </p>

                        <p className="mt-1 text-sm text-slate-700">
                          Motif : {getReasonLabel(archer)}
                        </p>

                        {isTemporary && (
                          <p className="mt-1 text-sm font-medium text-amber-700">
                            Interruption temporaire
                            {archer.expectedReturnDate
                              ? ` — Reprise envisagée : ${formatDate(
                                  archer.expectedReturnDate
                                )}`
                              : ""}
                          </p>
                        )}
                      </div>

                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            setSelectedId(isSelected ? null : archer.id)
                          }
                          className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                        >
                          {isSelected ? "Masquer les détails" : "Consulter"}
                        </button>

                        <button
                          type="button"
                          onClick={() => createNewArcherFromArchive(archer)}
                          className="rounded-xl bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800"
                        >
                          Créer une nouvelle fiche
                        </button>
                      </div>
                    </div>

                    {isSelected && (
                      <div className="mt-5 rounded-xl bg-slate-50 p-5">
                        <h4 className="font-semibold text-slate-900">
                          Informations conservées
                        </h4>

                        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                          <div>
                            <p className="text-xs font-medium uppercase text-slate-500">
                              Prénom
                            </p>
                            <p className="mt-1 text-sm text-slate-800">
                              {archer.firstName}
                            </p>
                          </div>

                          <div>
                            <p className="text-xs font-medium uppercase text-slate-500">
                              Nom
                            </p>
                            <p className="mt-1 text-sm text-slate-800">
                              {archer.lastName}
                            </p>
                          </div>

                          <div>
                            <p className="text-xs font-medium uppercase text-slate-500">
                              Date de naissance
                            </p>
                            <p className="mt-1 text-sm text-slate-800">
                              {formatDate(archer.birthDate)}
                            </p>
                          </div>

                          <div>
                            <p className="text-xs font-medium uppercase text-slate-500">
                              Sexe
                            </p>
                            <p className="mt-1 text-sm text-slate-800">
                              {archer.sex || "Non renseigné"}
                            </p>
                          </div>

                          <div>
                            <p className="text-xs font-medium uppercase text-slate-500">
                              Adresse électronique
                            </p>
                            <p className="mt-1 text-sm text-slate-800">
                              {archer.email || "Non renseignée"}
                            </p>
                          </div>

                          <div>
                            <p className="text-xs font-medium uppercase text-slate-500">
                              Téléphone
                            </p>
                            <p className="mt-1 text-sm text-slate-800">
                              {archer.phone || "Non renseigné"}
                            </p>
                          </div>

                          <div>
                            <p className="text-xs font-medium uppercase text-slate-500">
                              Motif principal
                            </p>
                            <p className="mt-1 text-sm text-slate-800">
                              {archer.reason || "Non précisé"}
                            </p>
                          </div>

                          <div>
                            <p className="text-xs font-medium uppercase text-slate-500">
                              Précision du motif
                            </p>
                            <p className="mt-1 text-sm text-slate-800">
                              {archer.reasonDetail || "Non renseignée"}
                            </p>
                          </div>

                          {isTemporary && (
                            <div>
                              <p className="text-xs font-medium uppercase text-slate-500">
                                Date prévisionnelle de reprise
                              </p>
                              <p className="mt-1 text-sm text-slate-800">
                                {formatDate(archer.expectedReturnDate)}
                              </p>
                            </div>
                          )}
                        </div>

                        <div className="mt-6">
                          <h4 className="font-semibold text-slate-900">
                            Dernières affiliations et licences
                          </h4>

                          {(archer.memberships || []).length === 0 ? (
                            <p className="mt-2 text-sm text-slate-500">
                              Aucune affiliation enregistrée.
                            </p>
                          ) : (
                            <div className="mt-3 space-y-3">
                              {archer.memberships.map(
                                (membership, index) => (
                                  <div
                                    key={
                                      membership.id ||
                                      `${archer.id}-${index}`
                                    }
                                    className="rounded-lg border border-slate-200 bg-white p-4"
                                  >
                                    <p className="font-medium text-slate-800">
                                      {membership.club}
                                    </p>

                                    {(membership.licenses || []).length ===
                                    0 ? (
                                      <p className="mt-2 text-sm text-slate-500">
                                        Aucune licence enregistrée.
                                      </p>
                                    ) : (
                                      <div className="mt-2 space-y-1">
                                        {membership.licenses.map(
                                          (license, licenseIndex) => (
                                            <p
                                              key={
                                                license.id ||
                                                `${membership.club}-${licenseIndex}`
                                              }
                                              className="text-sm text-slate-600"
                                            >
                                              {license.federation} —{" "}
                                              {license.number || "Sans numéro"}
                                            </p>
                                          )
                                        )}
                                      </div>
                                    )}
                                  </div>
                                )
                              )}
                            </div>
                          )}
                        </div>

                        <p className="mt-5 text-xs text-slate-500">
                          Les informations de matériel ne sont pas conservées
                          dans cette archive. Les anciennes affiliations et
                          licences constituent des références historiques et
                          ne sont pas automatiquement réactivées.
                        </p>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <div className="mt-6">
          <Link
            href="/archers"
            className="text-sm font-medium text-blue-700 hover:underline"
          >
            ← Retour à la liste des archers actifs
          </Link>
        </div>
      </div>
    </main>
  );
}
