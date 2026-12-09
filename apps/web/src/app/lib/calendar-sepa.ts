export type CalendarSepaPlan = {
  version: string; startsOn: string; endsBefore: string;
  netCents: number; vatCents: number; grossCents: number;
  periods: { key: string; from: string; until: string; grossCents: number }[];
  collections: { key: string; periodKeys: string[]; grossCents: number; invoiceOn: string; collectOn: string }[];
};
export const calendarDateLabel = (value: string) => new Date(value + "T12:00:00Z").toLocaleDateString("de-DE", { timeZone: "Europe/Berlin" });
export function calendarLastDay(exclusiveEnd: string) {
  const date = new Date(exclusiveEnd + "T12:00:00Z"); date.setUTCDate(date.getUTCDate() - 1);
  return date.toLocaleDateString("de-DE", { timeZone: "Europe/Berlin" });
}
