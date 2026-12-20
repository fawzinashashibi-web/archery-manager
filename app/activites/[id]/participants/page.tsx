
"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";

type ActivityParticipantStatus =
  | "registered"
  | "present"
  | "withdrawn"
  | "completed";

type LicenseDeclarationStatus =
  | "unverified"
  | "verified"
  | "to_regularize";

type ProvisionalLicenseDeclaration = {
  licenseNumber?: string;
  federationName?: string;
  organizationName?: string;
  validUntil?: string;
  verificationStatus: LicenseDeclarationStatus;
  declaredAt: string;
};

type ActivityParticipant = {
  id: string;
  activityId: string;
  archerProfileId: string;
  status: ActivityParticipantStatus;
  arrivedAt?: string;
  leftAt?: string;
  declaredCategoryId?: string;
  confirmedCategoryId?: string;
  createdAt: string;
  updatedAt?: string;
};

type SavedArcher = {
  id: string;
  firstName: string;
  lastName: string;
  birthDate?: string;
  sex?: string;
  email?: string;
  phone?: string;
  memberships?: unknown[];
  licenses?: unknown[];
  photo?: string;
  sourceArchiveId?: string;
  personHistoryId?: string;
  archiveHistory?: unknown[];
  recordStatus?: "complete" | "provisional";
  provisionalLicenseDeclaration?: ProvisionalLicenseDeclaration;
};

type Activity = {
  id: string;
  title: string;
  type: string;
};

const PARTICIPANTS_STORAGE_KEY =
  "archery-manager-activity-participants";

const ARCHERS_STORAGE_KEY = "archers";

function getStatusLabel(status: ActivityParticipantStatus) {
  switch (status) {
    case "registered":
      return "Inscrit";
    case "present":
      return "Présent";
    case "withdrawn":
      return "Retiré";
    case "completed":
      return "Participation terminée";
  }
}

function getStatusColor(status: ActivityParticipantStatus) {
  switch (status) {
    case "registered":
      return "bg-blue-100 text-blue-800";
    case "present":
      return "bg-green-100 text-green-800";
    case "withdrawn":
      return "bg-red-100 text-red-800";
    case "completed":
      return "bg-slate-200 text-slate-700";
  }
}

function getLicenseStatusLabel(status: LicenseDeclarationStatus) {
  switch (status) {
    case "unverified":
      return "Non vérifiée";
    case "verified":
      return "Vérifiée";
    case "to_regularize":
      return "À régulariser";
  }
}

function getLicenseStatusColor(status: LicenseDeclarationStatus) {
  switch (status) {
    case "unverified":
      return "bg-amber-100 text-amber-800";
    case "verified":
      return "bg-green-100 text-green-800";
    case "to_regularize":
      return "bg-red-100 text-red-800";
  }
}

function ActivityParticipantsContent() {
  const params = useParams();
  const activityId = params.id as string;

  const [activity, setActivity] = useState<Activity | null>(null);
  const [archers, setArchers] = useState<SavedArcher[]>([]);
  const [participants, setParticipants] = useState<ActivityParticipant[]>([]);
  const [search, setSearch] = useState("");
  const [showNewArcherForm, setShowNewArcherForm] = useState(false);

  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [birthDate, setBirthDate] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");

  const [licenseNumber, setLicenseNumber] = useState("");
  const [federationName, setFederationName] = useState("");
  const [organizationName, setOrganizationName] = useState("");
  const [licenseValidUntil, setLicenseValidUntil] = useState("");
  const [licenseVerificationStatus, setLicenseVerificationStatus] =
    useState<LicenseDeclarationStatus>("unverified");

  const [message, setMessage] = useState("");

  useEffect(() => {
    try {
      const storedActivities = JSON.parse(
        localStorage.getItem("archery-manager-activities") || "[]"
      ) as Activity[];

      const foundActivity = storedActivities.find(
        (item) => item.id === activityId
      );

      setActivity(foundActivity || null);

      const storedArchers = JSON.parse(
        localStorage.getItem(ARCHERS_STORAGE_KEY) || "[]"
      ) as SavedArcher[];

      setArchers(storedArchers);

      const storedParticipants = JSON.parse(
        localStorage.getItem(PARTICIPANTS_STORAGE_KEY) || "[]"
      ) as ActivityParticipant[];

      setParticipants(storedParticipants);
    } catch {
      setActivity(null);
      setArchers([]);
      setParticipants([]);
    }
  }, [activityId]);

  function saveParticipants(updatedParticipants: ActivityParticipant[]) {
    localStorage.setItem(
      PARTICIPANTS_STORAGE_KEY,
      JSON.stringify(updatedParticipants)
    );

    setParticipants(updatedParticipants);
  }

  function saveArchers(updatedArchers: SavedArcher[]) {
    localStorage.setItem(
      ARCHERS_STORAGE_KEY,
      JSON.stringify(updatedArchers)
    );

    setArchers(updatedArchers);
  }

  const activityParticipants = useMemo(() => {
    return participants.filter(
      (participant) => participant.activityId === activityId
    );
  }, [participants, activityId]);

  const participantArcherIds = useMemo(() => {
    return new Set(
      activityParticipants.map(
        (participant) => participant.archerProfileId
      )
    );
  }, [activityParticipants]);

  const availableArchers = useMemo(() => {
    const normalizedSearch = search.trim().toLowerCase();

    return archers.filter((archer) => {
      if (participantArcherIds.has(archer.id)) {
        return false;
      }

      if (!normalizedSearch) {
        return true;
      }

      const fullName =
        `${archer.firstName} ${archer.lastName}`.toLowerCase();

      return (
        fullName.includes(normalizedSearch) ||
        (archer.email || "").toLowerCase().includes(normalizedSearch)
      );
    });
  }, [archers, participantArcherIds, search]);

  function addParticipant(archer: SavedArcher) {
    const alreadyAdded = activityParticipants.some(
      (participant) => participant.archerProfileId === archer.id
    );

    if (alreadyAdded) {
      setMessage("Cet archer participe déjà à cette activité.");
      return;
    }

    const newParticipant: ActivityParticipant = {
      id: crypto.randomUUID(),
      activityId,
      archerProfileId: archer.id,
      status: "registered",
      createdAt: new Date().toISOString(),
    };

    saveParticipants([...participants, newParticipant]);
    setSearch("");

    setMessage(
      `${archer.firstName} ${archer.lastName} a été ajouté à l'activité.`
    );
  }

  function resetNewArcherForm() {
    setFirstName("");
    setLastName("");
    setBirthDate("");
    setEmail("");
    setPhone("");
    setLicenseNumber("");
    setFederationName("");
    setOrganizationName("");
    setLicenseValidUntil("");
    setLicenseVerificationStatus("unverified");
  }

  function createProvisionalArcher(
    event: React.FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    const normalizedFirstName = firstName.trim();
    const normalizedLastName = lastName.trim();

    if (!normalizedFirstName || !normalizedLastName) {
      setMessage("Le prénom et le nom sont obligatoires.");
      return;
    }

    const existingArcher = archers.find(
      (archer) =>
        archer.firstName.trim().toLowerCase() ===
          normalizedFirstName.toLowerCase() &&
        archer.lastName.trim().toLowerCase() ===
          normalizedLastName.toLowerCase() &&
        (!birthDate || archer.birthDate === birthDate)
    );

    if (existingArcher) {
      setMessage(
        "Une fiche correspondant à cette identité existe déjà. Vérifiez-la avant de créer une nouvelle fiche."
      );
      return;
    }

    const hasLicenseDeclaration =
      licenseNumber.trim() ||
      federationName.trim() ||
      organizationName.trim() ||
      licenseValidUntil;

    const licenseDeclaration: ProvisionalLicenseDeclaration | undefined =
      hasLicenseDeclaration
        ? {
            licenseNumber: licenseNumber.trim() || undefined,
            federationName: federationName.trim() || undefined,
            organizationName: organizationName.trim() || undefined,
            validUntil: licenseValidUntil || undefined,
            verificationStatus: licenseVerificationStatus,
            declaredAt: new Date().toISOString(),
          }
        : undefined;

    const newArcher: SavedArcher = {
      id: crypto.randomUUID(),
      firstName: normalizedFirstName,
      lastName: normalizedLastName,
      birthDate: birthDate || undefined,
      email: email.trim() || undefined,
      phone: phone.trim() || undefined,
      memberships: [],
      licenses: [],
      recordStatus: "provisional",
      provisionalLicenseDeclaration: licenseDeclaration,
    };

    const updatedArchers = [...archers, newArcher];

    saveArchers(updatedArchers);
    addParticipant(newArcher);

    resetNewArcherForm();
    setShowNewArcherForm(false);

    setMessage(
      hasLicenseDeclaration
        ? "La fiche provisoire a été créée et l'archer a été ajouté. Les informations de licence ont été enregistrées comme déclaration, sans création ni validation d'une licence officielle."
        : "La fiche provisoire a été créée et l'archer a été ajouté. Aucune affiliation ni licence n'a été créée."
    );
  }

  function updateParticipantStatus(
    participantId: string,
    status: ActivityParticipantStatus
  ) {
    const now = new Date().toISOString();

    const updatedParticipants = participants.map((participant) => {
      if (participant.id !== participantId) {
        return participant;
      }

      return {
        ...participant,
        status,
        arrivedAt:
          status === "present"
            ? participant.arrivedAt || now
            : participant.arrivedAt,
        leftAt:
          status === "completed" || status === "withdrawn"
            ? now
            : participant.leftAt,
        updatedAt: now,
      };
    });

    saveParticipants(updatedParticipants);
    setMessage("Le statut du participant a été mis à jour.");
  }

  if (!activity) {
    return (
      <main className="min-h-screen bg-slate-100 p-6 text-slate-900">
        <div className="mx-auto max-w-5xl">
          <Link
            href="/activites"
            className="text-sm text-slate-500 hover:text-slate-900"
          >
            ← Retour aux activités
          </Link>

          <div className="mt-8 rounded-xl bg-white p-6 shadow-sm">
            <h1 className="text-xl font-bold">
              Activité introuvable
            </h1>
            <p className="mt-2 text-slate-500">
              Cette activité n'existe pas ou n'est plus disponible.
            </p>
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-slate-100 p-6 text-slate-900 md:p-10">
      <div className="mx-auto max-w-5xl">
        <Link
          href={`/activites/${activityId}`}
          className="text-sm text-slate-500 hover:text-slate-900"
        >
          ← Retour à l'activité
        </Link>

        <div className="mt-5">
          <h1 className="text-3xl font-bold">
            Participants
          </h1>
          <p className="mt-2 text-slate-500">
            {activity.title}
          </p>
        </div>

        <div className="mt-8 rounded-xl bg-white p-6 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-xl font-semibold">
                Participants inscrits
              </h2>
              <p className="mt-1 text-sm text-slate-500">
                {activityParticipants.length} participant(s)
              </p>
            </div>

            <button
              type="button"
              onClick={() => setShowNewArcherForm(false)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm hover:bg-slate-50"
            >
              Rechercher un archer
            </button>
          </div>

          {message && (
            <div className="mt-5 rounded-lg bg-blue-50 p-3 text-sm text-blue-800">
              {message}
            </div>
          )}

          {activityParticipants.length === 0 ? (
            <p className="mt-6 rounded-lg bg-slate-50 p-5 text-sm text-slate-500">
              Aucun participant n'est encore inscrit à cette activité.
            </p>
          ) : (
            <div className="mt-6 divide-y divide-slate-200">
              {activityParticipants.map((participant) => {
                const archer = archers.find(
                  (item) => item.id === participant.archerProfileId
                );

                if (!archer) {
                  return null;
                }

                const declaration = archer.provisionalLicenseDeclaration;

                return (
                  <div
                    key={participant.id}
                    className="flex flex-col gap-4 py-4 sm:flex-row sm:items-start sm:justify-between"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold">
                        {archer.firstName} {archer.lastName}
                      </p>

                      {archer.recordStatus === "provisional" && (
                        <p className="mt-1 text-xs font-medium text-amber-700">
                          Fiche provisoire à compléter
                        </p>
                      )}

                      {declaration && (
                        <div className="mt-3 rounded-lg bg-slate-50 p-3 text-sm">
                          <p className="font-medium">
                            Licence déclarée
                          </p>

                          {declaration.licenseNumber && (
                            <p className="mt-1">
                              Numéro : {declaration.licenseNumber}
                            </p>
                          )}

                          {declaration.federationName && (
                            <p>
                              Fédération : {declaration.federationName}
                            </p>
                          )}

                          {declaration.organizationName && (
                            <p>
                              Organisation : {declaration.organizationName}
                            </p>
                          )}

                          {declaration.validUntil && (
                            <p>
                              Valable jusqu'au :{" "}
                              {new Date(
                                declaration.validUntil
                              ).toLocaleDateString("fr-FR")}
                            </p>
                          )}

                          <span
                            className={`mt-2 inline-block rounded-full px-3 py-1 text-xs font-medium ${getLicenseStatusColor(
                              declaration.verificationStatus
                            )}`}
                          >
                            {getLicenseStatusLabel(
                              declaration.verificationStatus
                            )}
                          </span>

                          <p className="mt-2 text-xs text-slate-500">
                            Ces informations sont déclaratives et ne
                            constituent pas une validation officielle.
                          </p>
                        </div>
                      )}

                      <span
                        className={`mt-3 inline-block rounded-full px-3 py-1 text-xs font-medium ${getStatusColor(
                          participant.status
                        )}`}
                      >
                        {getStatusLabel(participant.status)}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        value={participant.status}
                        onChange={(event) =>
                          updateParticipantStatus(
                            participant.id,
                            event.target.value as ActivityParticipantStatus
                          )
                        }
                        className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                      >
                        <option value="registered">Inscrit</option>
                        <option value="present">Présent</option>
                        <option value="withdrawn">Retiré</option>
                        <option value="completed">
                          Participation terminée
                        </option>
                      </select>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="mt-8 rounded-xl bg-white p-6 shadow-sm">
          <h2 className="text-xl font-semibold">
            Ajouter un participant
          </h2>

          <p className="mt-2 text-sm text-slate-500">
            Recherchez un archer déjà enregistré dans Archery Manager.
          </p>

          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Nom, prénom ou adresse e-mail..."
            className="mt-5 w-full rounded-lg border border-slate-300 p-3"
          />

          {availableArchers.length > 0 ? (
            <div className="mt-4 divide-y divide-slate-200">
              {availableArchers.map((archer) => (
                <div
                  key={archer.id}
                  className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div>
                    <p className="font-medium">
                      {archer.firstName} {archer.lastName}
                    </p>

                    {archer.email && (
                      <p className="text-sm text-slate-500">
                        {archer.email}
                      </p>
                    )}

                    {archer.recordStatus === "provisional" && (
                      <p className="mt-1 text-xs text-amber-700">
                        Fiche provisoire
                      </p>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => addParticipant(archer)}
                    className="rounded-lg bg-amber-500 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-amber-400"
                  >
                    Ajouter
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <p className="mt-4 text-sm text-slate-500">
              Aucun archer disponible ne correspond à cette recherche.
            </p>
          )}

          <div className="mt-6 border-t border-slate-200 pt-5">
            <button
              type="button"
              onClick={() => setShowNewArcherForm(!showNewArcherForm)}
              className="font-medium text-amber-700 hover:text-amber-800"
            >
              {showNewArcherForm
                ? "Annuler la création"
                : "+ Créer une fiche provisoire"}
            </button>
          </div>

          {showNewArcherForm && (
            <form
              onSubmit={createProvisionalArcher}
              className="mt-5 space-y-5 rounded-lg bg-slate-50 p-5"
            >
              <div>
                <h3 className="font-semibold">
                  Nouvelle fiche provisoire
                </h3>
                <p className="mt-1 text-sm text-slate-500">
                  Renseignez les informations communiquées par l'archer.
                  La fiche provisoire ne crée aucune affiliation ni licence
                  officielle.
                </p>
              </div>

              <div>
                <h4 className="mb-3 font-medium">
                  Identité de l'archer
                </h4>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-sm font-medium">
                      Prénom *
                    </label>
                    <input
                      type="text"
                      value={firstName}
                      onChange={(event) => setFirstName(event.target.value)}
                      required
                      className="w-full rounded-lg border border-slate-300 p-3"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-sm font-medium">
                      Nom *
                    </label>
                    <input
                      type="text"
                      value={lastName}
                      onChange={(event) => setLastName(event.target.value)}
                      required
                      className="w-full rounded-lg border border-slate-300 p-3"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-sm font-medium">
                      Date de naissance
                    </label>
                    <input
                      type="date"
                      value={birthDate}
                      onChange={(event) => setBirthDate(event.target.value)}
                      className="w-full rounded-lg border border-slate-300 p-3"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-sm font-medium">
                      Adresse e-mail
                    </label>
                    <input
                      type="email"
                      value={email}
                      onChange={(event) => setEmail(event.target.value)}
                      className="w-full rounded-lg border border-slate-300 p-3"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-sm font-medium">
                      Téléphone
                    </label>
                    <input
                      type="tel"
                      value={phone}
                      onChange={(event) => setPhone(event.target.value)}
                      className="w-full rounded-lg border border-slate-300 p-3"
                    />
                  </div>
                </div>
              </div>

              <div className="border-t border-slate-200 pt-5">
                <h4 className="font-medium">
                  Licence déclarée (facultatif)
                </h4>

                <p className="mt-1 text-sm text-slate-500">
                  Ces renseignements sont fournis par l'archer. Ils ne
                  créent pas une licence officielle dans Archery Manager.
                </p>

                <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-sm font-medium">
                      Numéro de licence
                    </label>
                    <input
                      type="text"
                      value={licenseNumber}
                      onChange={(event) =>
                        setLicenseNumber(event.target.value)
                      }
                      className="w-full rounded-lg border border-slate-300 p-3"
                      placeholder="Numéro communiqué par l'archer"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-sm font-medium">
                      Fédération
                    </label>
                    <input
                      type="text"
                      value={federationName}
                      onChange={(event) =>
                        setFederationName(event.target.value)
                      }
                      className="w-full rounded-lg border border-slate-300 p-3"
                      placeholder="Ex. FFTA, FFTL, IFAA..."
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-sm font-medium">
                      Organisation d'affiliation
                    </label>
                    <input
                      type="text"
                      value={organizationName}
                      onChange={(event) =>
                        setOrganizationName(event.target.value)
                      }
                      className="w-full rounded-lg border border-slate-300 p-3"
                      placeholder="Nom du club ou de la compagnie"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-sm font-medium">
                      Date de validité
                    </label>
                    <input
                      type="date"
                      value={licenseValidUntil}
                      onChange={(event) =>
                        setLicenseValidUntil(event.target.value)
                      }
                      className="w-full rounded-lg border border-slate-300 p-3"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-sm font-medium">
                      État de vérification
                    </label>
                    <select
                      value={licenseVerificationStatus}
                      onChange={(event) =>
                        setLicenseVerificationStatus(
                          event.target.value as LicenseDeclarationStatus
                        )
                      }
                      className="w-full rounded-lg border border-slate-300 bg-white p-3"
                    >
                      <option value="unverified">
                        Non vérifiée
                      </option>
                      <option value="verified">
                        Vérifiée par l'organisateur
                      </option>
                      <option value="to_regularize">
                        À régulariser
                      </option>
                    </select>
                    <p className="mt-2 text-xs text-slate-500">
                      Ne sélectionnez « Vérifiée » que si vous avez
                      effectivement contrôlé les justificatifs ou obtenu
                      une confirmation fiable.
                    </p>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap justify-end gap-3 border-t border-slate-200 pt-5">
                <button
                  type="button"
                  onClick={() => {
                    setShowNewArcherForm(false);
                    resetNewArcherForm();
                  }}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-sm hover:bg-white"
                >
                  Annuler
                </button>

                <button
                  type="submit"
                  className="rounded-lg bg-amber-500 px-5 py-2 text-sm font-semibold text-slate-950 hover:bg-amber-400"
                >
                  Créer la fiche et inscrire
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </main>
  );
}

export default function ActivityParticipantsPage() {
  return (
    <Suspense
      fallback={
        <main className="mx-auto max-w-5xl p-6">
          <p className="text-gray-600">Chargement des participants...</p>
        </main>
      }
    >
      <ActivityParticipantsContent />
    </Suspense>
  );
}
