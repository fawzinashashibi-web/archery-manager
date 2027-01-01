type TrainingScorecardHeaderProps = {
  sessionTitle: string;
  trainingDate: string;
  plannedStartAt: string | null;
  plannedEndAt: string | null;
  location: string | null;
  courseName: string;
  participantName?: string;
};

function formatDate(value: string): string {
  const [year, month, day] = value.slice(0, 10).split("-").map(Number);
  return new Intl.DateTimeFormat("fr-FR", { dateStyle: "long" }).format(new Date(year, month - 1, day));
}

function formatTime(value: string | null): string | null {
  if (!value) return null;
  return value.slice(11, 16);
}

/** Training-specific presentation for the shared activity scorecard model. */
export default function TrainingScorecardHeader({
  sessionTitle,
  trainingDate,
  plannedStartAt,
  plannedEndAt,
  location,
  courseName,
  participantName,
}: TrainingScorecardHeaderProps) {
  const date = plannedStartAt?.slice(0, 10) ?? trainingDate;
  const start = formatTime(plannedStartAt);
  const end = formatTime(plannedEndAt);

  return (
    <header className="mb-5 rounded-xl border border-blue-200 bg-blue-50/60 p-4">
      <p className="text-xs font-semibold uppercase tracking-wide text-blue-800">
        Fiche de score · Entraînement
      </p>
      <h1 className="mt-1 text-2xl font-semibold" id="scorecard-title">
        {sessionTitle}
      </h1>
      <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
        <div>
          <dt className="text-xs text-slate-500">Date</dt>
          <dd className="font-medium">{formatDate(date)}</dd>
        </div>
        <div>
          <dt className="text-xs text-slate-500">Horaires prévus</dt>
          <dd className="font-medium">
            {start ?? "Début non renseigné"}{end ? ` – ${end}` : " · Fin non renseignée"}
          </dd>
        </div>
        {location ? <div>
          <dt className="text-xs text-slate-500">Lieu</dt>
          <dd className="font-medium">{location}</dd>
        </div> : null}
        <div>
          <dt className="text-xs text-slate-500">Parcours</dt>
          <dd className="font-medium">{courseName}</dd>
        </div>
        {participantName ? <div>
          <dt className="text-xs text-slate-500">Archer / participant</dt>
          <dd className="font-medium">{participantName}</dd>
        </div> : null}
      </dl>
    </header>
  );
}
