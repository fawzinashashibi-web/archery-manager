/** Returns the current calendar date in the application's Europe/Paris business timezone. */
export function getParisDateInputValue(now: Date = new Date()): string {
  if (Number.isNaN(now.getTime())) throw new RangeError("now must be a valid date");
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Paris",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}
