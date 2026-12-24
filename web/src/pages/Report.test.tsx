import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SiteProvider } from "../lib/data";
import type { SiteClaim } from "../generated/site";
import { sitePages } from "../lib/pages";
import { liveClaim, makeClaim, makeReport, makeSite } from "../test-utils";
import ReportPage from "./Report";

const ref = (name: string, counted: number) => ({ name, date: name.slice(0, 10), status: "Proposed" as const, counted, needed: 8 });
const FILES: Record<string, unknown> = {
  "2027-03-11": makeReport({ date: "2027-03-11", counted: 2, hits: 2, events: makeReport().events.slice(0, 2) }),
  "2027-04-11": makeReport(),
};
const both = liveClaim([1, 1, 0], { reports: [ref("2027-04-11", 3), ref("2027-03-11", 2)] });
const writeText = vi.fn((_: string) => Promise.resolve());

beforeEach(() => {
  writeText.mockClear();
  vi.stubGlobal("fetch", (url: string) => {
    const file = FILES[/reports\/clm_fed_v1\/(.+)\.json/.exec(url)?.[1] ?? ""];
    return Promise.resolve(new Response(JSON.stringify(file ?? {}), { status: file ? 200 : 404 }));
  });
  vi.stubGlobal("navigator", Object.assign(Object.create(navigator) as Navigator, { clipboard: { writeText } }));
});
afterEach(() => vi.unstubAllGlobals());

const show = (item: SiteClaim, path = "report") =>
  render(
    <SiteProvider initial={makeSite([item])}>
      <MemoryRouter initialEntries={[`/claims/${item.claim.id}/${path}`]}>
        <Routes>
          <Route path="claims/:id/report" element={<ReportPage />} />
          <Route path="claims/:id/report/:name" element={<ReportPage />} />
        </Routes>
      </MemoryRouter>
    </SiteProvider>,
  );

describe("the report page", () => {
  it("shows the newest saved report", async () => {
    show(both);
    expect(await screen.findByText(/Saved 11 Apr 2027, in progress, 3 of 8 events/)).toBeInTheDocument();
    expect(screen.getAllByRole("heading", { level: 2 })).toHaveLength(9);
    expect(screen.queryByTestId("newer-report")).toBeNull();
  });

  it("keeps an old report's numbers, and says there is a newer one", async () => {
    show(both, "report/2027-03-11");
    expect(await screen.findByText(/Saved 11 Mar 2027, in progress, 2 of 8 events/)).toBeInTheDocument();
    expect(screen.getByText(/2 of 2 went as claimed/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /See the report saved 11 Apr 2027/ })).toHaveAttribute("href", "/claims/clm_fed_v1/report/2027-04-11");
  });

  it("shows today's numbers and says they are not saved, until one is", () => {
    show(liveClaim([1, 1, 0], { unsaved_report: makeReport() }));
    expect(screen.getByText(/Not saved yet, in progress, 3 of 8 events/)).toBeInTheDocument();
    expect(screen.getByText(/they can still change/)).toBeInTheDocument();
  });

  it("says so when there is no such report, no report at all, or it will not load", async () => {
    show(both, "report/2020-01-01").unmount();
    const { unmount } = show(both, "report/2020-01-01");
    expect(screen.getByRole("heading", { name: "No such report" })).toBeInTheDocument();
    unmount();
    const draft = show(makeClaim());
    expect(screen.getByRole("heading", { name: "No report yet" })).toBeInTheDocument();
    draft.unmount();
    show(liveClaim([1], { reports: [ref("2027-01-11", 1)] }));
    expect(await screen.findByRole("alert")).toHaveTextContent("could not be loaded");
  });
});

describe("the Cite panel", () => {
  const open = async (path?: string) => {
    show(both, path);
    fireEvent.click(await screen.findByRole("button", { name: "Cite" }));
    await screen.findByRole("button", { name: "APA" });
  };
  const copied = async (n = 1) => {
    fireEvent.click(screen.getByRole("button", { name: "Copy" }));
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(n));
    return writeText.mock.calls[n - 1]![0];
  };

  it("copies the citation in the style chosen, leading to the report on screen", async () => {
    await open("report/2027-03-11");
    for (const s of ["APA", "MLA", "Chicago", "BibTeX", "RIS"]) expect(screen.getByRole("button", { name: s })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "MLA" }));
    const text = await copied();
    expect(text).toContain("in progress, 2 of 8 events, 11 Mar. 2027");
    expect(text).toContain("/claims/clm_fed_v1/report/2027-03-11");
  });

  it("copies a one-paragraph summary with the citation", async () => {
    await open();
    fireEvent.click(screen.getByRole("button", { name: "Summary" }));
    const [summary, cited, ...rest] = (await copied()).split("\n\n");
    expect(rest).toEqual([]);
    expect(summary).toContain("not that the news caused it.");
    expect(cited).toMatch(/^someone\. \(2027, April 11\)/);
  });

  it("copies the whole report as Markdown, with full addresses", async () => {
    await open();
    fireEvent.click(screen.getByRole("button", { name: "Full report" }));
    const md = await copied();
    expect(md.match(/^## /gm)).toHaveLength(10);
    expect(md).toContain("## Cite this report");
    expect(md).not.toMatch(/\]\((?!https?:\/\/)/);
  });
});

describe("pages of their own", () => {
  it("gives the newest report and every saved one an address, and drafts none", () => {
    const paths = (c: SiteClaim) => sitePages(makeSite([c])).filter((p) => p.path.includes("/report"));
    expect(paths(both).map((p) => [p.path, !!p.hidden])).toEqual([
      ["claims/clm_fed_v1/report", false],
      ["claims/clm_fed_v1/report/2027-04-11", true],
      ["claims/clm_fed_v1/report/2027-03-11", true],
    ]);
    expect(paths(makeClaim())).toEqual([]);
  });
});
