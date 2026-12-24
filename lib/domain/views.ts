import type {
  CompetitionStatus,
  Discipline,
  RegistrationStatus,
} from "@/lib/domain/types";

export type ScorePoint = {
  label: string;
  value: number;
};

export type UpcomingSession = {
  id: string;
  startsAt: string;
  title: string;
  location: string;
  discipline: Discipline;
  distanceMeters: number;
  groupName: string;
  clubName: string;
  mine: boolean;
};

export type ResultRow = {
  id: string;
  date: string;
  name: string;
  place: string;
  discipline: Discipline;
  distanceMeters: number;
  score: number;
  maxScore: number;
  rank: number;
  participants: number;
  status: CompetitionStatus;
};

export type CompetitionListItem = {
  id: string;
  date: string;
  name: string;
  location: string;
  discipline: Discipline;
  distanceMeters: number;
  status: CompetitionStatus;
  maxScore: number;
  participantCount: number;
  registrationStatus: RegistrationStatus | null;
};

export type TrainingRow = {
  id: string;
  date: string;
  label: string;
  distanceMeters: number;
  arrowCount: number;
  score: number;
  maxScore: number;
  perArrow: number;
};

export type Field = {
  label: string;
  value: string;
};

export type ArcherDashboard = {
  firstName: string;
  seasonLabel: string;
  clubName: string;
  profile: Field[];
  averageScore: number;
  sessionCount: number;
  bestScore: number;
  bestDate: string;
  sessionsThisMonth: number;
  deltaPoints: number;
  rank: number;
  rankingSize: number;
  series: ScorePoint[];
  chartAverage: number;
  nextSession: UpcomingSession | null;
  lastSession: {
    date: string;
    score: number;
    maxScore: number;
    arrowCount: number;
    distanceMeters: number;
    series: [number, number] | null;
  } | null;
  recentResults: ResultRow[];
};

export type TrainingPageData = {
  upcoming: UpcomingSession[];
  history: TrainingRow[];
};

export type CompetitionPageData = {
  upcoming: CompetitionListItem[];
  pending: ResultRow[];
  published: ResultRow[];
};

export type RankingRow = {
  id: string;
  rank: number;
  name: string;
  category: string;
  score: number;
  self: boolean;
};

export type RankingPageData = {
  label: string;
  updated: string;
  rows: RankingRow[];
};

export type MonthSummary = {
  id: string;
  label: string;
  sessions: number;
  average: number;
};

export type StatisticsPageData = {
  series: ScorePoint[];
  chartAverage: number;
  averageScore: number;
  sessionCount: number;
  bestScore: number;
  bestDate: string;
  deltaPoints: number;
  perArrow: number;
  months: MonthSummary[];
};

export type ProfilePageData = {
  name: string;
  clubLine: string;
  fields: Field[];
};

export type RegistrationRow = {
  id: string;
  createdAt: string;
  archerName: string;
  clubName: string;
  competitionName: string;
  status: RegistrationStatus;
};

export type AdminDashboard = {
  clubName: string;
  archerCount: number;
  clubCount: number;
  sessionsThisWeek: number;
  pendingRegistrations: number;
  upcoming: CompetitionListItem[];
  registrations: RegistrationRow[];
};

export type ArcherListItem = {
  id: string;
  name: string;
  licenseNumber: string;
  clubName: string;
  groupName: string;
  category: string;
  bow: string;
  discipline: string;
  self: boolean;
};

export type ClubDirectoryItem = {
  id: string;
  name: string;
  city: string;
  groups: {
    id: string;
    name: string;
    level: string;
    archerCount: number;
  }[];
};

export type ResultBoardRow = {
  id: string;
  date: string;
  competitionName: string;
  archerName: string;
  clubName: string;
  score: number;
  maxScore: number;
  rank: number;
  status: CompetitionStatus;
};
