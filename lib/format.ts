function dateFromIso(iso: string) {
  const [year, month, day] = iso.slice(0, 10).split("-").map(Number);
  return new Date(year, (month ?? 1) - 1, day ?? 1);
}

function capitalize(value: string) {
  return value.charAt(0).toLocaleUpperCase("fr-FR") + value.slice(1);
}

export function formatDate(iso: string) {
  return new Intl.DateTimeFormat("fr-FR", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(dateFromIso(iso));
}

export function formatDayMonth(iso: string) {
  return new Intl.DateTimeFormat("fr-FR", {
    day: "numeric",
    month: "short",
  }).format(dateFromIso(iso));
}

export function formatLongDate(iso: string) {
  return capitalize(
    new Intl.DateTimeFormat("fr-FR", {
      weekday: "long",
      day: "numeric",
      month: "long",
    }).format(dateFromIso(iso)),
  );
}

export function formatMonth(yearMonth: string) {
  const [year, month] = yearMonth.split("-").map(Number);
  return capitalize(
    new Intl.DateTimeFormat("fr-FR", {
      month: "long",
      year: "numeric",
    }).format(new Date(year, (month ?? 1) - 1, 1)),
  );
}

export function formatTime(iso: string) {
  const [hour, minute] = iso.slice(11, 16).split(":");
  if (!hour || !minute) {
    return "";
  }
  return `${hour}h${minute}`;
}

export function formatRank(rank: number) {
  return rank === 1 ? "1er" : `${rank}e`;
}

export function formatDecimal(value: number) {
  return new Intl.NumberFormat("fr-FR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

export function formatSignedPoints(value: number) {
  const sign = value > 0 ? "+" : "";
  return `${sign}${value} pts`;
}

export function fullName(person: { firstName: string; lastName: string }) {
  return `${person.firstName} ${person.lastName}`;
}

export function addDays(iso: string, days: number) {
  const date = dateFromIso(iso);
  date.setDate(date.getDate() + days);
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}
