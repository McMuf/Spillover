import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { SiteClaim } from "../generated/site";
import { makeClaim, makeSite } from "../test-utils";
import { Tracker } from "./Tracker";

const row = (id: string, date: string, hit: boolean, counted = true): SiteClaim["forward_log"][number] => ({ event_id: id, event_date: date, created_at: "2027-01-01T00:00:00Z", sha256: "a".repeat(64), status: "graded", hit, value: hit ? 0.21 : -0.18, counted, left_out: null, proof: "none", checkins: [] });
function show(over: Partial<SiteClaim> = {}) {
  const base = makeClaim("clm_fed_v1", { status: "Proposed" });
  const item: SiteClaim = {
    ...base,
    claim: { ...base.claim, event_type: "FOMC_DECISION", measure: "abs_excess_return", baseline: "constant_mean", expected_sign: "positive", instrument: { venue: "us_index", symbol: "SPX", basket: null } },
    score: { needed: 8, counted: 2, hits: 1, called_it: 6, busted: 2, luck: 37 / 256, result: null },
    forward_log: [row("a", "2027-01-27", true), row("b", "2027-03-17", false), row("c", "2027-03-18", true, false)],
    ...over,
  };
  return render(
    <MemoryRouter>
      <Tracker item={item} site={makeSite([item])} />
    </MemoryRouter>,
  );
}
afterEach(() => vi.unstubAllGlobals());

describe("the tracker", () => {
  it("puts the score next to what ordinary days would give", () => {
    show();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Does the S&P 500 move more than usual on Fed days?");
    expect(screen.getByTestId("score-line")).toHaveTextContent("1 of 2 so far");
    expect(screen.getByText(/Two ordinary days would score about 1\./)).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "2 of 8 results in, 1 as claimed" })).toBeInTheDocument();
  });
  it("picks out a result's layer when its row is tapped, and lets go on a second tap", () => {
    const { container } = show();
    const layers = () => [...container.querySelectorAll("[data-layer]")].map((l) => l.getAttribute("opacity"));
    const second = screen.getByRole("button", { name: /Missed/ });
    fireEvent.click(second);
    expect(layers()).toEqual(["0.25", "1"]);
    expect(second).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(second);
    expect(layers()).toEqual(["1", "1"]);
  });
  it("shows a set-aside result with the reason, not as a layer", () => {
    show();
    expect(screen.getByText(/Not counted: its days overlapped/)).toBeInTheDocument();
  });
});

/** The browser, with some of its abilities replaced. */
const real = window.navigator;
const browser = (over: object) =>
  vi.stubGlobal("navigator", Object.create(real, Object.fromEntries(Object.entries({ userAgent: "test", ...over }).map(([k, value]) => [k, { value }]))));
const openShare = () => fireEvent.click(screen.getByRole("button", { name: "Share" }));
const post = () => new URL(screen.getByRole("link", { name: "X" }).getAttribute("href")!).searchParams;

describe("sharing a claim", () => {
  const picture = (type: string) => vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, headers: new Headers({ "content-type": type }), blob: async () => new Blob(["x"], { type }) })));
  it("shows the very card a post will carry, and links to it", () => {
    show();
    openShare();
    expect(screen.getByRole("img", { name: /^The card:/ })).toHaveAttribute("src", "/share/clm_fed_v1-score.jpg");
    expect(post().get("url")).toMatch(/\/claims\/clm_fed_v1\/\?r=2$/);
    fireEvent.click(screen.getByRole("button", { name: "Past record" }));
    expect(screen.getByRole("img", { name: /^The card:/ })).toHaveAttribute("src", "/share/clm_fed_v1-past.jpg");
    expect(post().get("url")).toMatch(/\/claims\/clm_fed_v1\/past\/\?r=2$/);
    expect(post().get("text")).toContain("across 36 past events.");
  });
  it("copies the link for Discord, and says what to do with it", async () => {
    const writeText = vi.fn(async (_: string) => {});
    browser({ clipboard: { writeText } });
    show();
    openShare();
    fireEvent.click(screen.getByRole("button", { name: "Discord" }));
    expect(await screen.findByText(/Paste it in a chat/)).toBeInTheDocument();
    expect(writeText.mock.calls[0]![0]).toMatch(/\/claims\/clm_fed_v1\/\?r=2$/);
    expect(screen.getByRole("link", { name: "Open Discord" })).toHaveAttribute("href", "https://discord.com/app");
  });
  it("opens Messages with the link, on devices that have it", () => {
    browser({ userAgent: "iPhone" });
    const { unmount } = show();
    openShare();
    expect(decodeURIComponent(screen.getByRole("link", { name: "Messages" }).getAttribute("href")!)).toMatch(/^sms:\?&body=http.*\/claims\/clm_fed_v1\/\?r=2$/);
    unmount();
    browser({ userAgent: "Windows NT 10.0" });
    show();
    openShare();
    expect(screen.queryByRole("link", { name: "Messages" })).toBeNull();
  });
  it("gives Instagram a tall picture of the card that was picked, as a story or a post", async () => {
    picture("image/jpeg");
    show();
    openShare();
    fireEvent.click(screen.getByRole("button", { name: "Past record" }));
    fireEvent.click(screen.getByRole("button", { name: "Instagram" }));
    const src = () => screen.getByRole("img", { name: /^The picture for Instagram/ }).getAttribute("src");
    expect(src()).toBe("/share/clm_fed_v1-past-story.jpg");
    fireEvent.click(screen.getByRole("button", { name: "Post" }));
    expect(src()).toBe("/share/clm_fed_v1-past-post.jpg");
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(screen.getByRole("button", { name: "Discord" })).toBeInTheDocument();
  });
  it("still has cards for a claim with no score", () => {
    show({ score: null });
    openShare();
    expect(screen.getByRole("link", { name: "X" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Instagram" }));
    expect(screen.getByRole("img", { name: /^The picture for Instagram/ })).toHaveAttribute("src", "/share/clm_fed_v1-score-story.jpg");
  });
  it("uses the phone's share sheet where there is one", async () => {
    picture("image/jpeg");
    const share = vi.fn(async (_: ShareData) => {});
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    browser({ canShare: () => true, share });
    show();
    openShare();
    fireEvent.click(screen.getByRole("button", { name: "Instagram" }));
    fireEvent.click(screen.getByRole("button", { name: "Share image" }));
    await waitFor(() => expect(share).toHaveBeenCalled());
    expect(share.mock.calls[0]![0].files![0]!.name).toBe("spillover-clm_fed_v1-score-story.jpg");
  });
  it("says so when the image cannot be loaded, and never saves a web page as a picture", async () => {
    picture("text/html");
    show();
    openShare();
    fireEvent.click(screen.getByRole("button", { name: "Save image" }));
    expect(await screen.findByText(/could not be loaded/)).toBeInTheDocument();
  });
});
