import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import type { SiteClaim } from "../generated/site";
import { makeClaim } from "../test-utils";
import { Verify } from "./Verify";

type Log = SiteClaim["forward_log"];
const log = [
  { event_id: "fomc_2026-12-09", event_date: "2026-12-09", status: "graded", proof: "present" },
  { event_id: "fomc_2027-01-27", event_date: "2027-01-27", status: "open", proof: "none" },
] as Log;
const locked = (forward_log: Log): SiteClaim => {
  const c = makeClaim("clm_demo_v1", { forward_log });
  return { ...c, claim: { ...c.claim, registered_at: "2026-11-21T01:39:49Z" } };
};
const show = (item: SiteClaim, at = "/claims/clm_demo_v1") =>
  render(
    <MemoryRouter initialEntries={[at]}>
      <Verify item={item} repo="McMuf/Spillover" />
    </MemoryRouter>,
  );

describe("Locked and Verify", () => {
  it("shows the date, and opens the proof when asked", () => {
    show(locked(log));
    expect(screen.getByText(/Locked 21 Nov 2026/)).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Check the dates yourself" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Verify" }));
    expect(screen.getByRole("link", { name: "See its history" })).toHaveAttribute("href", "https://github.com/McMuf/Spillover/commits/main/claims/clm_demo_v1.yaml");
    expect(screen.getByRole("link", { name: "Proof for 9 Dec 2026" })).toHaveAttribute("href", "https://github.com/McMuf/Spillover/blob/main/predictions/clm_demo_v1/fomc_2026-12-09.json.ots");
    // No proof is claimed for a prediction that does not have one yet.
    expect(screen.queryByRole("link", { name: "Proof for 27 Jan 2027" })).toBeNull();
    expect(screen.getByText("Proof on its way")).toBeInTheDocument();
  });
  it("says the claim's own date relies on GitHub, and does not mention Bitcoin when there is no such proof", () => {
    show(locked([]), "/claims/clm_demo_v1#verify");
    expect(screen.getByText(/relies on GitHub/)).toBeVisible();
    expect(screen.queryByText(/Bitcoin/)).toBeNull();
  });
  it("offers nothing to verify for a draft", () => {
    show(makeClaim());
    expect(screen.queryByRole("button")).toBeNull();
  });
});
