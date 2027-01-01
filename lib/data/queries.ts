"use cache";

import {
  bowLabels,
  categoryLabels,
  disciplineLabels,
  handednessLabels,
} from "@/lib/domain/labels";
import type {
  Archer,
  Club,
  ClubSession,
  Competition,
  Group,
  ViewerContext,
} from "@/lib/domain/types";
import type {
  AdminDashboard,
  ArcherDashboard,
  ArcherListItem,
  ClubDirectoryItem,
  CompetitionListItem,
  CompetitionPageData,
  ProfilePageData,
  RankingPageData,
  RegistrationRow,
  ResultBoardRow,
  ResultRow,
  StatisticsPageData,
  TrainingPageData,
  TrainingRow,
  UpcomingSession,
} from "@/lib/domain/views";
import { addDays, formatDayMonth, formatMonth, fullName } from "@/lib/format";
import {
  archers,
  clubLadder,
  clubSessions,
  clubs,
  competitions,
  currentArcherId,
  groups,
  ladderLabel,
  ladderUpdated,
  referenceDate,
  registrations,
  results,
  seasonLabel,
  trainings,
} from "@/lib/data/fixtures";

/**
 * Accès aux données.
 * Les signatures restent asynchrones pour être remplacées par des requêtes
 * Supabase sans changer les pages. Le cache actuel fige les jeux fictifs :
 * il sera retiré, ou remplacé par un cache privé, quand les données
 * dépendront de l'utilisateur connecté.
 */

function indexBy<T extends { id: string }>(items: readonly T[]) {
  return new Map(items.map((item) => [item.id, item]));
}

function requireById<T>(map: Map<string, T>, id: string) {
  const value = map.get(id);
  if (!value) {
    throw new Error(`Référence inconnue : ${id}`);
  }
  return value;
}

function mean(values: number[]) {
  if (values.length === 0) {
    return 0;
  }
  return values.reduce((total, value) => total + value, 0) / values.length;
}

function recentDelta(scores: number[]) {
  if (scores.length < 8) {
    return 0;
  }
  const recent = scores.slice(-4);
  const previous = scores.slice(-8, -4);
  return Math.round(mean(recent) - mean(previous));
}

const archersById = indexBy(archers);
const clubsById = indexBy(clubs);
const groupsById = indexBy(groups);
const competitionsById = indexBy(competitions);

function currentArcher() {
  return requireById(archersById, currentArcherId);
}

function scoredTrainings() {
  return trainings
    .filter((session) => session.archerId === currentArcherId)
    .slice()
    .sort((a, b) => a.date.localeCompare(b.date));
}

function toSession(session: ClubSession): UpcomingSession {
  const archer = currentArcher();
  return {
    id: session.id,
    startsAt: session.startsAt,
    title: session.title,
    location: session.location,
    discipline: session.discipline,
    distanceMeters: session.distanceMeters,
    groupName: requireById(groupsById, session.groupId).name,
    clubName: requireById(clubsById, session.clubId).shortName,
    mine: session.groupId === archer.groupId && session.clubId === archer.clubId,
  };
}

function upcomingSessions() {
  return clubSessions
    .filter((session) => session.startsAt.slice(0, 10) >= referenceDate)
    .slice()
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt))
    .map(toSession);
}

function competitionItems(): CompetitionListItem[] {
  const ownRegistrations = registrations.filter(
    (registration) => registration.archerId === currentArcherId,
  );

  return competitions
    .slice()
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((competition) => ({
      id: competition.id,
      date: competition.date,
      name: competition.name,
      location: competition.location,
      discipline: competition.discipline,
      distanceMeters: competition.distanceMeters,
      status: competition.status,
      maxScore: competition.maxScore,
      participantCount: competition.participantCount,
      registrationStatus:
        ownRegistrations.find((registration) => registration.competitionId === competition.id)
          ?.status ?? null,
    }));
}

function resultRow(result: (typeof results)[number], competition: Competition): ResultRow {
  return {
    id: result.id,
    date: competition.date,
    name: competition.name,
    place: competition.location,
    discipline: competition.discipline,
    distanceMeters: competition.distanceMeters,
    score: result.score,
    maxScore: competition.maxScore,
    rank: result.rank,
    participants: competition.participantCount,
    status: competition.status,
  };
}

function archerResults(archerId: string) {
  return results
    .filter((result) => result.archerId === archerId)
    .map((result) => resultRow(result, requireById(competitionsById, result.competitionId)))
    .sort((a, b) => b.date.localeCompare(a.date));
}

function registrationRows(): RegistrationRow[] {
  return registrations
    .slice()
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map((registration) => {
      const archer = requireById(archersById, registration.archerId);
      const competition = requireById(competitionsById, registration.competitionId);
      return {
        id: registration.id,
        createdAt: registration.createdAt,
        archerName: fullName(archer),
        clubName: requireById(clubsById, archer.clubId).shortName,
        competitionName: competition.name,
        status: registration.status,
      };
    });
}

function profileFields(archer: Archer, club: Club, group: Group) {
  return [
    { label: "Fédération", value: archer.federation },
    { label: "Licence", value: archer.licenseNumber },
    { label: "Club", value: club.name },
    { label: "Groupe", value: group.name },
    { label: "Catégorie", value: categoryLabels[archer.category] },
    { label: "Type d’arc", value: bowLabels[archer.bowType] },
    { label: "Discipline", value: disciplineLabels[archer.discipline] },
    { label: "Main d’arc", value: handednessLabels[archer.handedness] },
  ];
}

export async function getViewer(): Promise<ViewerContext> {
  const archer = currentArcher();
  const club = requireById(clubsById, archer.clubId);
  return {
    clubName: club.shortName,
    archerName: fullName(archer),
    archerMeta: `${categoryLabels[archer.category]} · ${bowLabels[archer.bowType]}`,
    organizerMeta: "Administrateur de club",
  };
}

export async function getArcherDashboard(): Promise<ArcherDashboard> {
  const archer = currentArcher();
  const club = requireById(clubsById, archer.clubId);
  const group = requireById(groupsById, archer.groupId);
  const sessions = scoredTrainings();
  const scores = sessions.map((session) => session.score);
  const best = sessions.reduce((current, session) =>
    session.score > current.score ? session : current,
  );
  const ladder = clubLadder.slice().sort((a, b) => b.score - a.score);
  const last = sessions.at(-1) ?? null;
  const month = referenceDate.slice(0, 7);

  return {
    firstName: archer.firstName,
    seasonLabel,
    clubName: club.name,
    profile: profileFields(archer, club, group).filter((field) =>
      ["Fédération", "Club", "Groupe", "Catégorie", "Type d’arc", "Discipline"].includes(
        field.label,
      ),
    ),
    averageScore: Math.round(mean(scores)),
    sessionCount: sessions.length,
    bestScore: best.score,
    bestDate: best.date,
    sessionsThisMonth: sessions.filter((session) => session.date.startsWith(month)).length,
    deltaPoints: recentDelta(scores),
    rank: ladder.findIndex((entry) => entry.archerId === archer.id) + 1,
    rankingSize: ladder.length,
    series: sessions.map((session) => ({
      label: formatDayMonth(session.date),
      value: session.score,
    })),
    chartAverage: Math.round(mean(scores)),
    nextSession: upcomingSessions().find((session) => session.mine) ?? null,
    lastSession: last
      ? {
          date: last.date,
          score: last.score,
          maxScore: last.maxScore,
          arrowCount: last.arrowCount,
          distanceMeters: last.distanceMeters,
          series: last.series ?? null,
        }
      : null,
    recentResults: archerResults(archer.id)
      .filter((result) => result.status === "publiee")
      .slice(0, 4),
  };
}

export async function getTrainingPage(): Promise<TrainingPageData> {
  const history: TrainingRow[] = scoredTrainings()
    .slice()
    .reverse()
    .map((session) => ({
      id: session.id,
      date: session.date,
      label: session.label,
      distanceMeters: session.distanceMeters,
      arrowCount: session.arrowCount,
      score: session.score,
      maxScore: session.maxScore,
      perArrow: session.score / session.arrowCount,
    }));

  return {
    upcoming: upcomingSessions().filter(
      (session) => session.clubName === requireById(clubsById, currentArcher().clubId).shortName,
    ),
    history,
  };
}

export async function getCompetitionPage(): Promise<CompetitionPageData> {
  const own = archerResults(currentArcherId);
  return {
    upcoming: competitionItems().filter((competition) => competition.date >= referenceDate),
    pending: own.filter((result) => result.status === "saisie"),
    published: own.filter((result) => result.status === "publiee"),
  };
}

export async function getRankingPage(): Promise<RankingPageData> {
  const rows = clubLadder
    .slice()
    .sort((a, b) => b.score - a.score)
    .map((entry, index) => {
      const archer = requireById(archersById, entry.archerId);
      return {
        id: archer.id,
        rank: index + 1,
        name: fullName(archer),
        category: categoryLabels[archer.category],
        score: entry.score,
        self: archer.id === currentArcherId,
      };
    });

  return { label: ladderLabel, updated: ladderUpdated, rows };
}

export async function getStatisticsPage(): Promise<StatisticsPageData> {
  const sessions = scoredTrainings();
  const scores = sessions.map((session) => session.score);
  const best = sessions.reduce((current, session) =>
    session.score > current.score ? session : current,
  );
  const last = sessions.at(-1);
  const buckets = new Map<string, number[]>();

  for (const session of sessions) {
    const key = session.date.slice(0, 7);
    const bucket = buckets.get(key) ?? [];
    bucket.push(session.score);
    buckets.set(key, bucket);
  }

  return {
    series: sessions.map((session) => ({
      label: formatDayMonth(session.date),
      value: session.score,
    })),
    chartAverage: Math.round(mean(scores)),
    averageScore: Math.round(mean(scores)),
    sessionCount: sessions.length,
    bestScore: best.score,
    bestDate: best.date,
    deltaPoints: recentDelta(scores),
    perArrow: last ? last.score / last.arrowCount : 0,
    months: [...buckets.entries()].map(([key, values]) => ({
      id: key,
      label: formatMonth(key),
      sessions: values.length,
      average: Math.round(mean(values)),
    })),
  };
}

export async function getProfilePage(): Promise<ProfilePageData> {
  const archer = currentArcher();
  const club = requireById(clubsById, archer.clubId);
  const group = requireById(groupsById, archer.groupId);
  return {
    name: fullName(archer),
    clubLine: `${club.name} · ${club.city}`,
    fields: [
      ...profileFields(archer, club, group),
      { label: "Saison", value: seasonLabel },
    ],
  };
}

export async function getAdminDashboard(): Promise<AdminDashboard> {
  const club = requireById(clubsById, currentArcher().clubId);
  const weekEnd = addDays(referenceDate, 7);
  const sessionsThisWeek = clubSessions.filter((session) => {
    const day = session.startsAt.slice(0, 10);
    return day >= referenceDate && day < weekEnd;
  }).length;

  return {
    clubName: club.name,
    archerCount: archers.length,
    clubCount: clubs.length,
    sessionsThisWeek,
    pendingRegistrations: registrations.filter((registration) => registration.status === "en_attente")
      .length,
    upcoming: competitionItems()
      .filter((competition) => competition.date >= referenceDate)
      .slice(0, 4),
    registrations: registrationRows().slice(0, 6),
  };
}

export async function getArcherDirectory(): Promise<ArcherListItem[]> {
  return archers
    .slice()
    .sort(
      (a, b) =>
        a.lastName.localeCompare(b.lastName, "fr") ||
        a.firstName.localeCompare(b.firstName, "fr"),
    )
    .map((archer) => ({
      id: archer.id,
      name: fullName(archer),
      licenseNumber: archer.licenseNumber,
      clubName: requireById(clubsById, archer.clubId).shortName,
      groupName: requireById(groupsById, archer.groupId).name,
      category: categoryLabels[archer.category],
      bow: bowLabels[archer.bowType],
      discipline: disciplineLabels[archer.discipline],
      self: archer.id === currentArcherId,
    }));
}

export async function getClubDirectory(): Promise<ClubDirectoryItem[]> {
  return clubs.map((club) => ({
    id: club.id,
    name: club.name,
    city: club.city,
    groups: groups
      .filter((group) => group.clubId === club.id)
      .map((group) => ({
        id: group.id,
        name: group.name,
        level: group.level,
        archerCount: archers.filter((archer) => archer.groupId === group.id).length,
      })),
  }));
}

export async function getSessionPlanner(): Promise<UpcomingSession[]> {
  return upcomingSessions();
}

export async function getCompetitionManager(): Promise<CompetitionListItem[]> {
  return competitionItems()
    .slice()
    .sort((a, b) => b.date.localeCompare(a.date));
}

export async function getRegistrationList(): Promise<RegistrationRow[]> {
  return registrationRows();
}

export async function getResultBoard(): Promise<ResultBoardRow[]> {
  return results
    .map((result) => {
      const competition = requireById(competitionsById, result.competitionId);
      const archer = requireById(archersById, result.archerId);
      return {
        id: result.id,
        date: competition.date,
        competitionName: competition.name,
        archerName: fullName(archer),
        clubName: requireById(clubsById, archer.clubId).shortName,
        score: result.score,
        maxScore: competition.maxScore,
        rank: result.rank,
        status: competition.status,
      };
    })
    .sort((a, b) => b.date.localeCompare(a.date) || a.rank - b.rank);
}
