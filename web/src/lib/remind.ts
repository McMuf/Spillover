import type { SiteData } from "../generated/site";
import { reportName } from "./lookup";

/**
 * A calendar file for the next scheduled report. It is a plain file on the site, so a reminder needs
 * no account and no email. Release times are fixed by the agencies: 2 p.m. in New York for a Fed
 * decision, 8:30 a.m. for the inflation and jobs reports.
 */
const TIME: Record<string, [number, number]> = { fed: [14, 0], cpi: [8, 30], jobs: [8, 30] };

export const reminderPath = (report: string): string => `remind/${report}.ics`;

/** A New York wall-clock time on a date, as UTC, whatever daylight saving does that day. */
export function newYorkTime(date: string, [hour, minute]: [number, number]): Date {
  const asIfUtc = new Date(`${date}T${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}:00Z`);
  const shown = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", hourCycle: "h23" }).format(asIfUtc);
  const behind = (hour - Number(shown) + 24) % 24; // New York is 4 or 5 hours behind UTC
  return new Date(asIfUtc.getTime() + behind * 3_600_000);
}

const stamp = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");
const text = (s: string) => s.replace(/([\\;,])/g, "\\$1").replace(/\n/g, "\\n");
/** Calendar lines may be at most 75 bytes; longer ones continue on the next line after a space. */
const fold = (line: string) => line.replace(/(.{73})(?=.)/g, "$1\r\n ");

export function reminderFile(report: string, date: string, page: string, madeOn: string): string {
  const start = newYorkTime(date, TIME[report] ?? [9, 0]);
  const { one } = reportName(report);
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Spillover//Report reminders//EN",
    "BEGIN:VEVENT",
    `UID:${report}-${date}@spillover`,
    `DTSTAMP:${madeOn.replace(/-/g, "")}T000000Z`,
    `DTSTART:${stamp(start)}`,
    `DTEND:${stamp(new Date(start.getTime() + 30 * 60_000))}`,
    `SUMMARY:${text(`US ${one}`.replace("US Fed", "Fed"))}`,
    `DESCRIPTION:${text(`What usually happens after it: ${page}\nResearch, not investment advice.`)}`,
    `URL:${page}`,
    "BEGIN:VALARM",
    "ACTION:DISPLAY",
    `DESCRIPTION:${text(`Tomorrow: ${one}`)}`,
    "TRIGGER:-P1D",
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
  ];
  return `${lines.map(fold).join("\r\n")}\r\n`;
}

/** The next date of each report on the site, soonest first; reports with no known date come last. */
export function nextReports(site: SiteData): { report: string; date: string | null }[] {
  const by = new Map(site.lookups.map((l) => [l.report, l.next_date]));
  return [...by].map(([report, date]) => ({ report, date })).sort((a, b) => (a.date ?? "9999").localeCompare(b.date ?? "9999"));
}

export function reminderFiles(site: SiteData, siteUrl: string): { path: string; body: string }[] {
  return nextReports(site).flatMap(({ report, date }) => {
    const market = site.lookups.find((l) => l.report === report)?.market;
    return date && market ? [{ path: reminderPath(report), body: reminderFile(report, date, `${siteUrl}after/${report}/${market}/`, site.meta.data_as_of) }] : [];
  });
}
