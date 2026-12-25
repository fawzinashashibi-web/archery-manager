"use client";

import Link from "next/link";
import { archiveArcherDirectoryRecord, notifyArcherDirectoryChanged } from "@/lib/data/archer-directory-service";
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

type ArchiveEpisode = {
  id: string;
  archivedAt: string;
  reason: string;
  reasonDetail?: string;
  expectedReturnDate?: string;
  memberships: Membership[];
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
  sourceArchiveId?: string;
  personHistoryId?: string;

  // Historique des archivages précédents transmis lors d'un retour.
  archiveHistory?: ArchiveEpisode[];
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

  // Historique cumulatif de tous les épisodes d'archivage.
  history?: ArchiveEpisode[];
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

const archiveReasons = [
  "Départ volontaire",
  "Interruption temporaire",
  "Radiation",
  "Décès",
  "Déménagement",
  "Fin d'activité",
  "Doublon de fiche",
  "Autre motif",
];

const temporaryReasons = [
  "Blessure",
  "Maladie",
  "Pause volontaire",
  "Autres raisons",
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

function getArchivedArcherKey(archer: ArchivedArcher) {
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

function cloneEpisode(episode: ArchiveEpisode): ArchiveEpisode {
  return {
    ...episode,
    memberships: cloneMemberships(episode.memberships),
  };
}

/**
 * Transforme une archive en épisode historique autonome.
 * Les données de chaque épisode restent indépendantes.
 */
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

/**
 * Construit l'historique cumulatif d'un archer.
 *
 * Trois sources sont prises en compte :
 * 1. Les anciennes archives déjà enregistrées.
 * 2. L'historique transmis à la fiche active lors de sa recréation.
 * 3. Le nouvel épisode d'archivage.
 *
 * Les épisodes sont identifiés par leur identifiant d'archive.
 * Un épisode déjà présent n'est donc jamais ajouté deux fois.
 */
function buildCumulativeHistory(
  previousArchives: ArchivedArcher[],
  carriedHistory: ArchiveEpisode[],
  currentArchive: ArchivedArcher
): ArchiveEpisode[] {
  const episodes = new Map<string, ArchiveEpisode>();

  function addEpisode(episode: ArchiveEpisode) {
    if (!episode || !episode.id) return;

    // Un épisode déjà enregistré n'est pas dupliqué.
    if (!episodes.has(episode.id)) {
      episodes.set(episode.id, cloneEpisode(episode));
    }
  }

  // 1. Reprise des historiques déjà présents dans les archives.
  for (const archive of previousArchives) {
    if (archive.history && archive.history.length > 0) {
      for (const episode of archive.history) {
        addEpisode(episode);
      }
    } else {
      // Compatibilité avec les anciennes archives sans historique cumulatif.
      addEpisode(archiveToEpisode(archive));
    }
  }

  // 2. Reprise de l'historique conservé dans la fiche active.
  for (const episode of carriedHistory || []) {
    addEpisode(episode);
  }

  // 3. Ajout du nouvel épisode.
  const currentEpisode = archiveToEpisode(currentArchive);

  // L'épisode actuel est prioritaire s'il existe déjà sous le même identifiant.
  episodes.set(currentEpisode.id, currentEpisode);

  return Array.from(episodes.values()).sort((a, b) => {
    const dateA = new Date(a.archivedAt).getTime();
    const dateB = new Date(b.archivedAt).getTime();

    return dateA - dateB;
  });
}

/**
 * Regroupe les éventuelles fiches correspondant à une même identité.
 *
 * Les informations d'historique et l'identifiant de personne
 * sont conservés pendant ce regroupement.
 */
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
        archiveHistory: (archer.archiveHistory || []).map(cloneEpisode),
      });
    } else {
      const current = grouped.get(key)!;

      current.email = current.email || archer.email;
      current.phone = current.phone || archer.phone;
      current.photo = current.photo || archer.photo;

      // Préserver les références historiques déjà disponibles.
      current.personHistoryId =
        current.personHistoryId || archer.personHistoryId;

      current.sourceArchiveId =
        current.sourceArchiveId || archer.sourceArchiveId;

      // Compléter l'historique sans ajouter de doublons.
      const historyMap = new Map<string, ArchiveEpisode>();

      for (const episode of [
        ...(current.archiveHistory || []),
        ...(archer.archiveHistory || []),
      ]) {
        if (episode?.id && !historyMap.has(episode.id)) {
          historyMap.set(episode.id, cloneEpisode(episode));
        }
      }

      current.archiveHistory = Array.from(historyMap.values());
    }

    const target = grouped.get(key)!;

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
          existingMembership.licenses.push({ ...license });
        }
      }
    }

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
        existingMembership.licenses.push({ ...license });
      }
    }
  }

  return Array.from(grouped.values()).map((archer) => ({
    ...archer,
    archiveHistory: (archer.archiveHistory || []).map(cloneEpisode),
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

  async function archiveArcher(id: string) {
    const archer = savedArchers.find((item) => item.id === id);

    if (!archer) return;

    const reasonChoice = window.prompt(
      [
        `Motif de l'archivage de ${archer.firstName} ${archer.lastName} :`,
        "",
        ...archiveReasons.map(
          (reason, index) => `${index + 1}. ${reason}`
        ),
        "",
        "Saisissez le numéro correspondant au motif.",
      ].join("\n")
    );

    if (reasonChoice === null) return;

    const reasonIndex = Number(reasonChoice.trim()) - 1;

    if (
      !Number.isInteger(reasonIndex) ||
      reasonIndex < 0 ||
      reasonIndex >= archiveReasons.length
    ) {
      alert("Motif invalide. L'archivage est annulé.");
      return;
    }

    const reason = archiveReasons[reasonIndex];
    let reasonDetail = "";
    let expectedReturnDate = "";

    if (reason === "Interruption temporaire") {
      const temporaryChoice = window.prompt(
        [
          "Précisez la cause de l'interruption temporaire :",
          "",
          ...temporaryReasons.map(
            (item, index) => `${index + 1}. ${item}`
          ),
          "",
          "Saisissez le numéro correspondant.",
        ].join("\n")
      );

      if (temporaryChoice === null) return;

      const temporaryIndex = Number(temporaryChoice.trim()) - 1;

      if (
        !Number.isInteger(temporaryIndex) ||
        temporaryIndex < 0 ||
        temporaryIndex >= temporaryReasons.length
      ) {
        alert("Cause invalide. L'archivage est annulé.");
        return;
      }

      reasonDetail = temporaryReasons[temporaryIndex];

      if (reasonDetail === "Autres raisons") {
        const detail = window.prompt(
          "Veuillez préciser la raison de l'interruption :"
        );

        if (detail === null) return;

        if (!detail.trim()) {
          alert("La précision du motif est obligatoire.");
          return;
        }

        reasonDetail = `${reasonDetail} : ${detail.trim()}`;
      }

      const returnDate = window.prompt(
        "Date prévisionnelle de reprise (AAAA-MM-JJ), facultative :"
      );

      if (returnDate === null) return;

      if (returnDate.trim()) {
        const datePattern = /^\d{4}-\d{2}-\d{2}$/;

        if (!datePattern.test(returnDate.trim())) {
          alert("Format de date invalide. Utilisez AAAA-MM-JJ.");
          return;
        }

        const parsedDate = new Date(
          `${returnDate.trim()}T00:00:00`
        );

        if (
          Number.isNaN(parsedDate.getTime()) ||
          parsedDate.toISOString().slice(0, 10) !== returnDate.trim()
        ) {
          alert("La date indiquée n'est pas valide.");
          return;
        }

        expectedReturnDate = returnDate.trim();
      }
    }

    if (reason === "Autre motif") {
      const detail = window.prompt(
        "Veuillez préciser le motif de l'archivage :"
      );

      if (detail === null) return;

      if (!detail.trim()) {
        alert("La précision du motif est obligatoire.");
        return;
      }

      reasonDetail = detail.trim();
    }

    const reasonDescription = reasonDetail
      ? `${reason} — ${reasonDetail}`
      : reason;

    const finalConfirmation = window.confirm(
      [
        "Confirmer l'archivage de cet archer ?",
        "",
        `Archer : ${archer.firstName} ${archer.lastName}`,
        `Motif : ${reasonDescription}`,
        expectedReturnDate
          ? `Date prévisionnelle de reprise : ${expectedReturnDate}`
          : "",
        "",
        "La fiche active sera retirée. Les informations essentielles seront conservées dans les archives.",
        "",
        "Les épisodes d'archivage précédents, les affiliations et les licences historiques seront conservés.",
        "",
        "Cette opération ne constitue pas une suppression de l'historique sportif.",
      ]
        .filter(Boolean)
        .join("\n")
    );

    if (!finalConfirmation) return;

    try {
      const existingArchive = JSON.parse(
        localStorage.getItem("archivedArchers") || "[]"
      ) as ArchivedArcher[];

      /*
       * Retrouver l'identité historique de l'archer.
       *
       * La référence personHistoryId est prioritaire.
       * En son absence, on utilise le lien vers l'archive source,
       * puis une clé construite à partir de l'identité.
       */
      const linkedArchive = archer.sourceArchiveId
        ? existingArchive.find(
            (item) => item.id === archer.sourceArchiveId
          )
        : undefined;

      const personHistoryId =
        archer.personHistoryId ||
        linkedArchive?.personHistoryId ||
        linkedArchive?.id ||
        getArcherKey(archer);

      const currentIdentityKey = getArcherKey(archer);

      /*
       * Recherche de tous les épisodes précédents appartenant
       * à cette même personne.
       */
      const previousArchives = existingArchive.filter((item) => {
        if (item.personHistoryId === personHistoryId) {
          return true;
        }

        if (linkedArchive && item.id === linkedArchive.id) {
          return true;
        }

        return getArchivedArcherKey(item) === currentIdentityKey;
      });

      /*
       * Un identifiant de fiche ne doit pas être archivé deux fois.
       * Un même archer peut toutefois avoir plusieurs fiches actives
       * successives, chacune donnant lieu à un nouvel épisode.
       */
      if (existingArchive.some((item) => item.id === id)) {
        alert(
          "Cette fiche figure déjà dans les archives. L'archivage est annulé."
        );
        return;
      }

      const archivedAt = new Date().toISOString();

      const archived: ArchivedArcher = {
        id: archer.id,
        personHistoryId,
        firstName: archer.firstName,
        lastName: archer.lastName,
        birthDate: archer.birthDate,
        sex: archer.sex,
        email: archer.email,
        phone: archer.phone,
        memberships: cloneMemberships(archer.memberships),
        archivedAt,
        reason,
        reasonDetail: reasonDetail || undefined,
        expectedReturnDate: expectedReturnDate || undefined,
      };

      /*
       * Construction de l'historique cumulatif.
       *
       * On reprend aussi archiveHistory depuis la fiche active :
       * c'est indispensable lorsqu'un archer revient à partir
       * d'une archive puis est archivé une nouvelle fois.
       */
      archived.history = buildCumulativeHistory(
        previousArchives,
        archer.archiveHistory || [],
        archived
      );

      const updatedArchers = savedArchers.filter(
        (item) => item.id !== id
      );

      /*
       * Préparer les données avant leur enregistrement.
       */
      const archiveData = JSON.stringify([
        ...existingArchive,
        archived,
      ]);

      const activeData = JSON.stringify(updatedArchers);

      // Désactiver également le profil et clôturer ses adhésions/licences
      // dans l'annuaire partagé utilisé par les activités et compétitions.
      await archiveArcherDirectoryRecord(id);

      // Enregistrer l'archive et retirer la fiche des effectifs actifs.
      localStorage.setItem("archivedArchers", archiveData);
      localStorage.setItem("archers", activeData);
      notifyArcherDirectoryChanged();

      /*
       * Suppression des équipements associés à la fiche active.
       *
       * Les équipements historiques des activités ne sont pas
       * concernés : ils doivent rester dans leurs instantanés.
       */
      for (const key of ["archerBows", "archerArrowSets"]) {
        const storedRecords = localStorage.getItem(key);

        if (!storedRecords) continue;

        const records = JSON.parse(storedRecords);

        if (Array.isArray(records)) {
          localStorage.setItem(
            key,
            JSON.stringify(
              records.filter(
                (item) => item.archerProfileId !== id
              )
            )
          );
        }
      }

      setSavedArchers(updatedArchers);

      const previousEpisodeCount = archived.history.length - 1;

      alert(
        `${archer.firstName} ${archer.lastName} a été archivé avec succès.\n\n` +
          `Épisodes d'archivage conservés : ${archived.history.length}.\n` +
          `Épisodes précédents repris : ${previousEpisodeCount}.`
      );
    } catch (error) {
      console.error("Erreur lors de l'archivage :", error);

      alert(
        "Une erreur est survenue pendant l'archivage. Vérifiez le stockage local avant de recommencer."
      );
    }
  }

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

          <div className="flex flex-col gap-3 sm:flex-row">
            <Link
              href="/archers/nouveau"
              className="inline-flex items-center justify-center rounded-xl bg-blue-700 px-5 py-3 font-semibold text-white shadow-sm transition hover:bg-blue-800"
            >
              + Ajouter un archer
            </Link>

            <Link
              href="/archers/archives"
              className="inline-flex items-center justify-center rounded-xl border border-slate-300 bg-white px-5 py-3 font-semibold text-slate-700 shadow-sm transition hover:bg-slate-50"
            >
              Archives des archers
            </Link>
          </div>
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
                  <th className="px-5 py-4 font-semibold">Type d&apos;arc</th>
                  <th className="px-5 py-4 font-semibold">Statut</th>
                  <th className="px-5 py-4 text-center font-semibold">
                    Actions
                  </th>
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

                    <td className="px-5 py-4 text-center">
                      {savedArchers.some((item) => item.id === archer.id) && (
                        <button
                          type="button"
                          onClick={() => archiveArcher(archer.id)}
                          title={`Archiver ${archer.name}`}
                          aria-label={`Archiver ${archer.name}`}
                          className="rounded-lg p-2 text-red-600 transition hover:bg-red-50 hover:text-red-800"
                        >
                          <svg
                            xmlns="http://www.w3.org/2000/svg"
                            width="20"
                            height="20"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          >
                            <path d="M3 6h18" />
                            <path d="M8 6V4h8v2" />
                            <path d="m19 6-1 14H6L5 6" />
                            <path d="M10 11v6" />
                            <path d="M14 11v6" />
                          </svg>
                        </button>
                      )}
                    </td>
                  </tr>
                ))}

                {filteredArchers.length === 0 && (
                  <tr>
                    <td
                      colSpan={6}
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