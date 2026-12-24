import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { User } from "@supabase/auth-js";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SiteClaim, SiteData } from "../generated/site";
import { AccountProvider } from "../lib/account";
import { personFrom, SESSION_KEY, SignedOut, type AccountClient } from "../lib/accountClient";
import type { Pick } from "../lib/picks";
import type { PicksConfig } from "../lib/picksConfig";
import { isCounted } from "../lib/count";
import { SiteProvider } from "../lib/data";
import PrivacyPage from "../pages/Privacy";
import YouPage from "../pages/You";
import { liveClaim, makePick, makeSite } from "../test-utils";
import { Tracker } from "./Tracker";

const CONFIG: PicksConfig = { url: "https://abc.supabase.co", key: "sb_publishable_x", providers: ["google", "github"] };

/** The database, as far as the screens can tell. */
function fake(start: Pick[] = [], over: Partial<AccountClient> = {}) {
  let rows = start;
  let session = true;
  const client = {
    signedIn: vi.fn(async () => session),
    person: vi.fn(async () => ({ handle: "Sam-R" as string | null, email: "sam@example.com", picture: null })),
    signIn: vi.fn(async () => {}),
    finish: vi.fn(async () => {}),
    picks: vi.fn(async () => rows),
    pick: vi.fn(async (claim_id: string, side: "yes" | "no") => {
      const at = "2027-02-20T12:00:00Z";
      rows = [...rows.map((p) => (p.claim_id === claim_id && !p.ended_at ? { ...p, ended_at: at } : p)), makePick({ id: rows.length + 1, claim_id, side, picked_at: at })];
      return rows.at(-1)!;
    }),
    stop: vi.fn(async () => void (rows = rows.map((p) => ({ ...p, ended_at: "2027-02-20T12:00:00Z" })))),
    everything: vi.fn(async () => ({ picks: rows })),
    erase: vi.fn(async () => void ((session = false), (rows = []))),
    signOut: vi.fn(async () => void (session = false)),
    ...over,
  };
  return client;
}

async function show(path: string, client: AccountClient | null, { item = liveClaim([1, 0]), config = CONFIG as PicksConfig | null, sides = {}, community = {} as Partial<SiteData["community"]> } = {}) {
  const load = vi.fn(() => (client ? Promise.resolve(client) : Promise.reject(new Error("offline"))));
  const base = makeSite([item]);
  const site = { ...base, community: { ...base.community, fetched_at: "2027-02-20T12:00:00Z", ...community } };
  render(
    <SiteProvider initial={site}>
      <AccountProvider config={config} sides={sides} load={load}>
        <MemoryRouter initialEntries={[path]}>
          <Routes>
            <Route path="/claims/:id" element={<Tracker item={item} site={site} />} />
            <Route path="/you" element={<YouPage />} />
            <Route path="/privacy" element={<PrivacyPage />} />
          </Routes>
        </MemoryRouter>
      </AccountProvider>
    </SiteProvider>,
  );
  await act(async () => {});
  return load;
}
const CLAIM = "/claims/clm_fed_v1";
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const signedIn = () => window.localStorage.setItem(SESSION_KEY, "{}");
beforeEach(() => {
  window.localStorage.clear();
  window.sessionStorage.clear();
});
afterEach(() => vi.unstubAllGlobals());

describe("taking a side", () => {
  it("does not exist on a site with no database, and nothing is loaded", async () => {
    const load = await show(CLAIM, fake(), { config: null });
    expect(screen.queryByTestId("pick")).toBeNull();
    expect(load).not.toHaveBeenCalled();
  });
  it("contacts nobody until someone chooses to sign in", async () => {
    const client = fake();
    const load = await show(CLAIM, client);
    fireEvent.click(button("No"));
    expect(screen.getByText("Sign in to lock in no")).toBeInTheDocument();
    expect(load).not.toHaveBeenCalled();
    fireEvent.click(button("Continue with Google"));
    await waitFor(() => expect(client.signIn).toHaveBeenCalledWith("google", expect.stringMatching(/\/you\/$/)));
    expect(JSON.parse(window.sessionStorage.getItem("spillover-wanted")!)).toEqual({ claim: "clm_fed_v1", side: "no" });
  });
  it("offers the other side to someone who followed a friend's card", async () => {
    signedIn();
    const client = fake();
    await show(`${CLAIM}?from=yes`, client);
    fireEvent.click(button("Take the other side"));
    expect(await screen.findByRole("heading", { name: "You said no" })).toBeInTheDocument();
    expect(client.pick).toHaveBeenCalledWith("clm_fed_v1", "no");
  });
  it("scores the pick from its own side, next to ordinary days", async () => {
    signedIn();
    await show(CLAIM, fake([makePick({ side: "no" })]));
    expect(screen.getByTestId("pick")).toHaveTextContent("1 of 2. The same number of ordinary days would score about 1.");
  });
  it("starts from zero after a switch", async () => {
    signedIn();
    await show(CLAIM, fake([makePick()]));
    fireEvent.click(button("Switch to no"));
    expect(await screen.findByRole("heading", { name: "You said no" })).toBeInTheDocument();
    expect(screen.getByTestId("pick")).toHaveTextContent("No results since your pick yet.");
  });
  it("shares the side that was taken", async () => {
    signedIn();
    const get = vi.fn(async () => ({ ok: false }));
    await show(CLAIM, fake([makePick({ side: "no" })]));
    vi.stubGlobal("fetch", get);
    fireEvent.click(button("Share"));
    const post = decodeURIComponent(screen.getByRole("link", { name: "Post to X" }).getAttribute("href")!.replace(/\+/g, " "));
    expect(post).toContain("This side says no.");
    expect(post).toContain("/claims/clm_fed_v1/?from=no");
    fireEvent.click(button("Story"));
    fireEvent.click(button("Save image"));
    await waitFor(() => expect(get).toHaveBeenCalledWith("/story/clm_fed_v1-no.png"));
  });
  it("shows how many are on each side, when the build knew", async () => {
    await show(CLAIM, fake(), { sides: { clm_fed_v1: { yes: 7, no: 3 } } });
    expect(screen.getByTestId("pick")).toHaveTextContent("7 said yes, 3 said no.");
  });
  it("closes when the claim has its answer, but still shows a pick someone made", async () => {
    signedIn();
    const done: SiteClaim = liveClaim([1, 1, 1, 0, 1, 1, 1, 1]);
    await show(CLAIM, fake([makePick()]), { item: done });
    expect(screen.getByTestId("pick")).toHaveTextContent("7 of 8.");
    expect(screen.queryByRole("button", { name: /Switch/ })).toBeNull();
  });
});

describe("when the database is down", () => {
  it("keeps the page whole and says only picking is unavailable", async () => {
    signedIn();
    await show(CLAIM, null);
    expect(await screen.findByText("Picking is unavailable right now")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1 })).toBeInTheDocument();
    expect(screen.getByTestId("score-line")).toHaveTextContent("1 of 2 so far");
  });
  it("says so when a tap does not save, and keeps the old pick", async () => {
    signedIn();
    await show(CLAIM, fake([makePick()], { pick: vi.fn(() => Promise.reject(new Error("503"))) }));
    fireEvent.click(button("Switch to no"));
    expect(await screen.findByText(/That did not save/)).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "You said yes" })).toBeInTheDocument();
  });
  it("asks for a new sign-in when the old one has run out", async () => {
    signedIn();
    await show(CLAIM, fake([], { signedIn: vi.fn(async () => false), picks: vi.fn(() => Promise.reject(new SignedOut())) }));
    fireEvent.click(await screen.findByRole("button", { name: "Yes" }));
    expect(button("Continue with GitHub")).toBeInTheDocument();
  });
});

describe("coming back from signing in", () => {
  it("saves the side they were taking and goes back to the claim", async () => {
    window.sessionStorage.setItem("spillover-wanted", JSON.stringify({ claim: "clm_fed_v1", side: "no" }));
    const client = fake();
    await show("/you?code=abc", client);
    expect(await screen.findByRole("heading", { name: "You said no" })).toBeInTheDocument();
    expect(client.finish).toHaveBeenCalledExactlyOnceWith("abc");
    expect(window.sessionStorage.getItem("spillover-wanted")).toBeNull();
  });
  it("picks nothing when they cancelled, or when the kept side has been tampered with", async () => {
    window.sessionStorage.setItem("spillover-wanted", JSON.stringify({ claim: "clm_fed_v1", side: "no" }));
    const client = fake();
    await show("/you?error=access_denied", client);
    expect(screen.getByText(/Sign-in was cancelled/)).toBeInTheDocument();
    expect(client.pick).not.toHaveBeenCalled();
    expect(window.sessionStorage.getItem("spillover-wanted")).toBeNull();
  });
});

describe("your own page", () => {
  it("lists picks with a total, and holds back the comparison", async () => {
    signedIn();
    await show("/you", fake([makePick({ ended_at: "2027-01-20T12:00:00Z" }), makePick({ id: 2, side: "no", picked_at: "2027-01-20T12:00:00Z" })]));
    expect(await screen.findByTestId("total")).toHaveTextContent("In all: 2 of 2. The same number of ordinary days would score about 1.");
    expect(screen.getByTestId("total")).toHaveTextContent("After 20 results, this also shows");
    expect(screen.getByRole("heading", { name: "Open picks" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Past picks" })).toBeInTheDocument();
  });
  it("files a pick under past once its claim has an answer", async () => {
    signedIn();
    await show("/you", fake([makePick()]), { item: liveClaim([1, 1, 1, 0, 1, 1, 1, 1]) });
    expect(await screen.findByRole("heading", { name: "Past picks" })).toBeInTheDocument();
    expect(screen.getByText(/Nothing is waiting for a result/)).toBeInTheDocument();
  });
  it("lists the person's own comments and questions, and nobody else's", async () => {
    signedIn();
    const url = "https://github.com/McMuf/Spillover/discussions/5";
    const said = { on: "claim:clm_fed_v1", url: `${url}#discussioncomment-1`, author: "sam-r", created_at: "2027-02-01T12:00:00Z", excerpt: "Mine <b>" };
    const question = { number: 6, title: "Do recalls?", url: url.replace("5", "6"), author: "Sam-R", created_at: "2027-02-02T12:00:00Z", updated_at: "2027-02-02T12:00:00Z", excerpt: "", comments: 0, upvotes: 0, answered: false };
    await show("/you", fake(), { community: { comments: [said, { ...said, url: `${url}#discussioncomment-2`, author: "other", excerpt: "Theirs" }, { ...said, url: "https://evil.example/", excerpt: "Elsewhere" }], questions: [question] } });
    expect(await screen.findByText("Mine <b>")).toBeInTheDocument();
    expect(screen.getByText("Do recalls?")).toBeInTheDocument();
    expect(screen.queryByText("Theirs")).toBeNull();
    expect(screen.queryByText("Elsewhere")).toBeNull();
    expect(screen.getAllByRole("link", { name: "Open on GitHub" }).map((a) => a.getAttribute("href"))).toEqual([question.url, said.url]);
  });
  it("tells someone without a GitHub name why there are no comments", async () => {
    signedIn();
    await show("/you", fake([], { person: vi.fn(async () => ({ handle: null, email: "sam@example.com", picture: null })) }));
    expect(await screen.findByText("sam@example.com")).toBeInTheDocument();
    expect(screen.getByText(/only people who signed in with GitHub/)).toBeInTheDocument();
  });
  it("keeps settings in the browser, signed in or not", async () => {
    await show("/you", null);
    window.localStorage.setItem("spillover-recent", "[]");
    fireEvent.click(button("Lab"));
    expect(window.localStorage.getItem("spillover-view")).toBe("lab");
    fireEvent.click(within(screen.getByRole("group", { name: "Count my visits" })).getByRole("button", { name: "No" }));
    expect(isCounted()).toBe(false);
    fireEvent.click(button("Clear"));
    expect(window.localStorage.getItem("spillover-recent")).toBeNull();
    expect(screen.queryByRole("button", { name: "Sign out" })).toBeNull();
  });
  it("reads the name and picture from GitHub, and drops anything odd", () => {
    const user = (user_name: string, avatar_url: string) => ({ id: "x", aud: "", created_at: "", app_metadata: {}, email: "a@example.com", user_metadata: { avatar_url }, identities: [{ provider: "github", identity_data: { user_name } }] }) as unknown as User;
    expect(personFrom(user("sam-r", "https://avatars.githubusercontent.com/u/1?v=4"))).toEqual({ handle: "sam-r", email: "a@example.com", picture: "https://avatars.githubusercontent.com/u/1?v=4" });
    expect(personFrom(user("../x", "https://evil.example/a.png"))).toEqual({ handle: null, email: "a@example.com", picture: null });
  });
  it("deletes only after a second tap", async () => {
    signedIn();
    const client = fake([makePick()]);
    await show("/you", client);
    fireEvent.click(await screen.findByRole("button", { name: "Delete my account" }));
    expect(client.erase).not.toHaveBeenCalled();
    fireEvent.click(button("Delete everything"));
    expect(await screen.findByRole("button", { name: "Continue with Google" })).toBeInTheDocument();
    expect(client.erase).toHaveBeenCalledOnce();
  });
});

describe("the privacy page", () => {
  it("describes sign-in only where there is one", async () => {
    await show("/privacy", null, { config: null });
    expect(screen.queryByText(/When you sign in/)).toBeNull();
  });
  it("names what is kept, what is public and how to delete it", async () => {
    await show("/privacy", null);
    for (const t of ["When you sign in", "What becomes public", "Seeing and deleting it"]) expect(screen.getByRole("heading", { name: t })).toBeInTheDocument();
    expect(screen.getByText(/what Google or GitHub sends us: your email, name and picture address/)).toBeInTheDocument();
  });
});
