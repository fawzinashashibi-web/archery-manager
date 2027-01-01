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

type ArchiveEpisode = {
  id: string;
  archivedAt: string;
  reason: string;
  reasonDetail?: string;
  expectedReturnDate?: string;
  memberships: Membership[];
};

type ArchivedArcher = {
  id: string;
  personHistoryId?: string;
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
  history?: ArchiveEpisode[];
};

type ArcherArchiveGroup = {
  key: string;
  personHistoryId: string;
  latestArchive: ArchivedArcher;
  episodes: ArchiveEpisode[];
  archives: ArchivedArcher[];
};

function normalize(value?: string) {
  return (value || "").trim().toLowerCase();
}

function getPersonKey(archer: ArchivedArcher) {
  if (archer.personHistoryId) {
    return `person:${archer.personHistoryId}`;
  }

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

function cloneMemberships(memberships?: Membership[]): Membership[] {
  return (memberships || []).map((membership) => ({
    ...membership,
    licenses: (membership.licenses || []).map((license) => ({
      ...license,
    })),
  }));
}

function archiveToEpisode(archive: ArchivedArcher): ArchiveEpisode {
  return {
    id: archive.id,
    archivedAt: archive.archivedAt,
    reason: archive.reason,
    reasonDetail: archive.reasonDetail,
    expectedReturnDate: archive.expectedReturnDate,
    memberships: cloneMemberships(archive.memberships),
  };
}

function getArchiveEpisodes(
  archives: ArchivedArcher[]
): ArchiveEpisode[] {
  const episodes = new Map<string, ArchiveEpisode>();

  for (const archive of archives) {
    // Reprendre les épisodes déjà cumulés dans l'archive.
    for (const episode of archive.history || []) {
      if (!episodes.has(episode.id)) {
        episodes.set(episode.id, {
          ...episode,
          memberships: cloneMemberships(episode.memberships),
        });
      }
    }

    // Ajouter également l'épisode propre à cette archive.
    // Cela assure la compatibilité avec les anciennes archives.
    const currentEpisode = archiveToEpisode(archive);

    episodes.set(currentEpisode.id, currentEpisode);
  }

  return Array.from(episodes.values()).sort(
    (a, b) =>
      new Date(a.archivedAt).getTime() -
      new Date(b.archivedAt).getTime()
  );
}

function buildArchiveGroups(
  archives: ArchivedArcher[]
): ArcherArchiveGroup[] {
  const grouped = new Map<string, ArchivedArcher[]>();

  for (const archive of archives) {
    const key = getPersonKey(archive);
    const existing = grouped.get(key) || [];

    existing.push(archive);
    grouped.set(key, existing);
  }

  return Array.from(grouped.entries())
    .map(([key, personArchives]) => {
      const sortedArchives = [...personArchives].sort(
        (a, b) =>
          new Date(a.archivedAt).getTime() -
          new Date(b.archivedAt).getTime()
      );

      const latestArchive =
        sortedArchives[sortedArchives.length - 1];

      const personHistoryId =
        latestArchive.personHistoryId || key;

      return {
        key,
        personHistoryId,
        latestArchive,
        episodes: getArchiveEpisodes(sortedArchives),
        archives: sortedArchives,
      };
    })
    .sort(
      (a, b) =>
        new Date(b.latestArchive.archivedAt).getTime() -
        new Date(a.latestArchive.archivedAt).getTime()
    );
}

function formatDate(value?: string) {
  if (!value) return "Non renseignée";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return value;

  return date.toLocaleDateString("fr-FR");
}

function formatDateTime(value?: string) {
  if (!value) return "Non renseignée";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return value;

  return date.toLocaleString("fr-FR");
}

function getReasonLabel(episode: ArchiveEpisode) {
  if (episode.reasonDetail) {
    return `${episode.reason} — ${episode.reasonDetail}`;
  }

  return episode.reason || "Non précisé";
}

export default function ArcherArchivesPage() {
  const router = useRouter();

  const [archivedArchers, setArchivedArchers] = useState<
    ArchivedArcher[]
  >([]);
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
        console.error(
          "Erreur lors du chargement des archives :",
          error
        );
        setArchivedArchers([]);
      } finally {
        setLoading(false);
      }
    }

    loadArchives();

    window.addEventListener("focus", loadArchives);

    return () => {
      window.removeEventListener("focus", loadArchives);
    };
  }, []);

  const archiveGroups = useMemo(
    () => buildArchiveGroups(archivedArchers),
    [archivedArchers]
  );

  const filteredArchers = useMemo(() => {
    const query = search.trim().toLowerCase();

    if (!query) return archiveGroups;

    return archiveGroups.filter((group) => {
      const archer = group.latestArchive;

      const searchableText = [
        archer.firstName,
        archer.lastName,
        archer.email,
        archer.phone,
        ...group.episodes.flatMap((episode) => [
          episode.reason,
          episode.reasonDetail,
          ...episode.memberships.map(
            (membership) => membership.club
          ),
          ...episode.memberships.flatMap((membership) =>
            (membership.licenses || []).flatMap((license) => [
              license.number,
              license.federation,
            ])
          ),
        ]),
      ]
        .join(" ")
        .toLowerCase();

      return searchableText.includes(query);
    });
  }, [archiveGroups, search]);

  function createNewArcherFromArchive(group: ArcherArchiveGroup) {
    const archer = group.latestArchive;

    const confirmed = window.confirm(
      [
        `Créer une nouvelle fiche pour ${archer.firstName} ${archer.lastName} ?`,
        "",
        "Les informations personnelles et les affiliations du dernier épisode seront proposées dans le formulaire.",
        "",
        `${group.episodes.length} épisode(s) d'archivage seront conservés dans l'historique de la personne.`,
        "",
        "Les anciennes licences seront conservées comme références historiques. Elles ne seront pas considérées comme actives sans vérification.",
        "",
        "Les archives originales ne seront pas modifiées.",
      ].join("\n")
    );

    if (!confirmed) return;

    try {
      const draft = {
        source: "archive",

        // Référence de la dernière fiche archivée.
        archiveId: archer.id,

        // Identifiant commun à tous les épisodes de cette personne.
        personHistoryId: group.personHistoryId,

        firstName: archer.firstName,
        lastName: archer.lastName,
        birthDate: archer.birthDate || "",
        sex: archer.sex || "",
        email: archer.email || "",
        phone: archer.phone || "",

        // Seules les affiliations du dernier épisode sont proposées
        // comme point de départ pour la nouvelle fiche active.
        previousMemberships: cloneMemberships(
          archer.memberships
        ),

        archivedAt: archer.archivedAt,
        archiveReason: archer.reason,
        archiveReasonDetail: archer.reasonDetail || "",

        // Historique complet, indépendant des affiliations actives.
        archiveHistory: group.episodes.map((episode) => ({
          ...episode,
          memberships: cloneMemberships(episode.memberships),
        })),

        // Références de toutes les archives successives.
        archiveIds: group.archives.map((item) => item.id),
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
            Consultez les dossiers historiques des archers, leurs
            différents épisodes d&apos;archivage, leurs affiliations et
            leurs licences successives.
          </p>
        </div>

        <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <p className="text-sm text-slate-500">
              Archers archivés
            </p>
            <p className="mt-2 text-3xl font-bold text-slate-900">
              {archiveGroups.length}
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <p className="text-sm text-slate-500">
              Épisodes d&apos;archivage
            </p>
            <p className="mt-2 text-3xl font-bold text-slate-900">
              {archivedArchers.length}
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <p className="text-sm text-slate-500">
              Dossiers correspondant à la recherche
            </p>
            <p className="mt-2 text-3xl font-bold text-blue-700">
              {filteredArchers.length}
            </p>
          </div>
        </div>

        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="border-b border-slate-200 p-5">
            <h2 className="mb-4 text-lg font-semibold text-slate-900">
              Dossiers des anciens archers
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
                {archiveGroups.length === 0
                  ? "Aucun archer n'est actuellement archivé."
                  : "Aucun archer ne correspond à votre recherche."}
              </p>

              <p className="mt-2 text-sm text-slate-500">
                Les archers archivés apparaîtront ici.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {filteredArchers.map((group) => {
                const archer = group.latestArchive;
                const isSelected = selectedId === group.key;

                return (
                  <div key={group.key} className="p-5">
                    <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
                      <div>
                        <h3 className="font-semibold text-slate-900">
                          {archer.firstName} {archer.lastName}
                        </h3>

                        <p className="mt-1 text-sm text-slate-500">
                          Dernier archivage :{" "}
                          {formatDate(archer.archivedAt)}
                        </p>

                        <p className="mt-1 text-sm text-slate-700">
                          Dernier motif :{" "}
                          {getReasonLabel(archiveToEpisode(archer))}
                        </p>

                        <div className="mt-2 flex flex-wrap gap-2">
                          <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-700">
                            {group.episodes.length} épisode(s)
                          </span>

                          {group.episodes.some(
                            (episode) =>
                              episode.reason ===
                              "Interruption temporaire"
                          ) && (
                            <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-medium text-amber-800">
                              Interruption temporaire dans l&apos;historique
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            setSelectedId(
                              isSelected ? null : group.key
                            )
                          }
                          className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                        >
                          {isSelected
                            ? "Masquer les détails"
                            : "Consulter l'historique"}
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            createNewArcherFromArchive(group)
                          }
                          className="rounded-xl bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800"
                        >
                          Créer une nouvelle fiche
                        </button>
                      </div>
                    </div>

                    {isSelected && (
                      <div className="mt-5 space-y-6 rounded-xl bg-slate-50 p-5">
                        <section>
                          <h4 className="font-semibold text-slate-900">
                            Identité et dernières coordonnées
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
                          </div>
                        </section>

                        <section>
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <h4 className="font-semibold text-slate-900">
                              Historique des archivages
                            </h4>

                            <span className="text-xs text-slate-500">
                              Du plus ancien au plus récent
                            </span>
                          </div>

                          <div className="mt-4 space-y-4">
                            {group.episodes.map((episode, index) => {
                              const isTemporary =
                                episode.reason ===
                                "Interruption temporaire";

                              return (
                                <div
                                  key={episode.id}
                                  className="rounded-xl border border-slate-200 bg-white p-4"
                                >
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <h5 className="font-semibold text-slate-900">
                                      Épisode {index + 1}
                                    </h5>

                                    <span className="text-xs text-slate-500">
                                      {formatDateTime(
                                        episode.archivedAt
                                      )}
                                    </span>
                                  </div>

                                  <div className="mt-3">
                                    <p className="text-xs font-medium uppercase text-slate-500">
                                      Motif
                                    </p>

                                    <p className="mt-1 text-sm text-slate-800">
                                      {getReasonLabel(episode)}
                                    </p>
                                  </div>

                                  {isTemporary && (
                                    <div className="mt-3">
                                      <p className="text-xs font-medium uppercase text-slate-500">
                                        Reprise envisagée
                                      </p>

                                      <p className="mt-1 text-sm text-slate-800">
                                        {formatDate(
                                          episode.expectedReturnDate
                                        )}
                                      </p>
                                    </div>
                                  )}

                                  <div className="mt-4">
                                    <p className="text-xs font-medium uppercase text-slate-500">
                                      Affiliations et licences lors de cet épisode
                                    </p>

                                    {episode.memberships.length === 0 ? (
                                      <p className="mt-2 text-sm text-slate-500">
                                        Aucune affiliation enregistrée.
                                      </p>
                                    ) : (
                                      <div className="mt-3 space-y-3">
                                        {episode.memberships.map(
                                          (membership, membershipIndex) => (
                                            <div
                                              key={
                                                membership.id ||
                                                `${episode.id}-${membershipIndex}`
                                              }
                                              className="rounded-lg border border-slate-200 bg-slate-50 p-3"
                                            >
                                              <p className="font-medium text-slate-800">
                                                {membership.club}
                                              </p>

                                              {membership.licenses.length ===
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
                                                          `${episode.id}-${membershipIndex}-${licenseIndex}`
                                                        }
                                                        className="text-sm text-slate-600"
                                                      >
                                                        {license.federation} —{" "}
                                                        {license.number ||
                                                          "Sans numéro"}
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
                                </div>
                              );
                            })}
                          </div>
                        </section>

                        <section>
                          <h4 className="font-semibold text-slate-900">
                            Synthèse des affiliations et licences historiques
                          </h4>

                          <p className="mt-1 text-sm text-slate-500">
                            Cette synthèse rassemble les informations de tous
                            les épisodes. Les épisodes détaillés ci-dessus
                            restent la référence pour connaître les périodes
                            et les affiliations successives.
                          </p>

                          {group.episodes.flatMap(
                            (episode) => episode.memberships
                          ).length === 0 ? (
                            <p className="mt-3 text-sm text-slate-500">
                              Aucune affiliation historique enregistrée.
                            </p>
                          ) : (
                            <div className="mt-3 space-y-3">
                              {Array.from(
                                new Map(
                                  group.episodes
                                    .flatMap((episode) =>
                                      episode.memberships.map(
                                        (membership) => ({
                                          ...membership,
                                          episodeDate: episode.archivedAt,
                                        })
                                      )
                                    )
                                    .map((membership, index) => [
                                      `${membership.club.toLowerCase()}-${membership.episodeDate}-${index}`,
                                      membership,
                                    ])
                                ).values()
                              ).map((membership, index) => (
                                <div
                                  key={`${membership.club}-${membership.episodeDate}-${index}`}
                                  className="rounded-lg border border-slate-200 bg-white p-3"
                                >
                                  <p className="font-medium text-slate-800">
                                    {membership.club}
                                  </p>

                                  <p className="mt-1 text-xs text-slate-500">
                                    Présent dans l&apos;archive du{" "}
                                    {formatDate(membership.episodeDate)}
                                  </p>

                                  {membership.licenses.length > 0 ? (
                                    <div className="mt-2 space-y-1">
                                      {membership.licenses.map(
                                        (license, licenseIndex) => (
                                          <p
                                            key={`${index}-${licenseIndex}`}
                                            className="text-sm text-slate-600"
                                          >
                                            {license.federation} —{" "}
                                            {license.number || "Sans numéro"}
                                          </p>
                                        )
                                      )}
                                    </div>
                                  ) : (
                                    <p className="mt-2 text-sm text-slate-500">
                                      Aucune licence enregistrée.
                                    </p>
                                  )}
                                </div>
                              ))}
                            </div>
                          )}
                        </section>

                        <p className="text-xs text-slate-500">
                          Les informations de matériel ne sont pas conservées
                          dans cette archive. Les affiliations et licences
                          historiques ne sont pas automatiquement réactivées.
                          Chaque épisode reste conservé séparément.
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