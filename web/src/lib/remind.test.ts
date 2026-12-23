import { describe, expect, it } from "vitest";
import { makeLookup, makeSite } from "../test-utils";
import { newYorkTime, nextReports, reminderFile, reminderFiles } from "./remind";

describe("reminders", () => {
  it("puts New York release times in UTC, in winter and in summer", () => {
    expect(newYorkTime("2027-01-27", [14, 0]).toISOString()).toBe("2027-01-27T19:00:00.000Z");
    expect(newYorkTime("2027-07-28", [14, 0]).toISOString()).toBe("2027-07-28T18:00:00.000Z");
    expect(newYorkTime("2027-07-02", [8, 30]).toISOString()).toBe("2027-07-02T12:30:00.000Z");
  });

  it("writes a calendar file with a day's warning, short lines and line ends calendars accept", () => {
    const file = reminderFile("fed", "2027-01-27", "https://owner.github.io/Spillover/after/fed/sp500/", "2026-12-22");
    expect(file).toContain("SUMMARY:Fed decision\r\n");
    expect(file).toContain("DTSTART:20270127T190000Z\r\n");
    expect(file).toContain("TRIGGER:-P1D\r\n");
    expect(file.split("\r\n").every((l) => l.length <= 75)).toBe(true);
    expect(file.replace(/\r\n /g, "")).toContain("https://owner.github.io/Spillover/after/fed/sp500/");
    expect(file.replace(/\r\n/g, "")).not.toMatch(/[\r\n]/);
  });

  it("offers a file only for reports with a known date, soonest first", () => {
    const site = { ...makeSite(), lookups: [makeLookup({ report: "cpi", next_date: null }), makeLookup(), makeLookup({ market: "dollar" })] };
    expect(nextReports(site)).toEqual([{ report: "fed", date: "2099-01-28" }, { report: "cpi", date: null }]);
    expect(reminderFiles(site, "https://x.example/").map((f) => f.path)).toEqual(["remind/fed.ics"]);
  });
});
