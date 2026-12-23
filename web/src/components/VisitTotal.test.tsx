import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { VisitTotal } from "./VisitTotal";

const reply = (body: unknown, status = 200) => {
  const get = vi.fn((_url: string) => Promise.resolve({ ok: status === 200, status, json: () => Promise.resolve(body) }));
  vi.stubGlobal("fetch", get);
  return get;
};

describe("the visit total", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("shows how many visits the site has had", async () => {
    const get = reply({ count: "1,234", count_unique: "1,234" });
    const { container } = render(<VisitTotal code="mysite" />);
    expect(await screen.findByText("1,234")).toBeInTheDocument();
    expect(container).toHaveTextContent("Site visits: 1,234 since December 23, 2026");
    expect(get.mock.calls).toHaveLength(1);
    expect(get.mock.calls[0]![0]).toMatch(/^https:\/\/mysite\.goatcounter\.com\/counter\/visit\.json\?start=2026-12-23&hour=\d+$/);
    expect(container.querySelector("a")).toBeNull();
  });

  it("shows 0 before the first visit is counted", async () => {
    reply({ count: "0" }, 404);
    const { container } = render(<VisitTotal code="mysite" />);
    await screen.findByText("0");
    expect(container).toHaveTextContent("Site visits: 0");
  });

  it.each([
    ["the public count is switched off", {}, 403],
    ["the reply is not a number", { count: "<b>9</b>" }, 200],
    ["the reply is empty", {}, 200],
  ])("shows nothing when %s", async (_why, body, status) => {
    const get = reply(body, status);
    const { container } = render(<VisitTotal code="mysite" />);
    await vi.waitFor(() => expect(get).toHaveBeenCalled());
    await new Promise((r) => setTimeout(r, 10));
    expect(container).toBeEmptyDOMElement();
  });

  it("asks nobody when counting is off", () => {
    const get = reply({ count: "5" });
    render(<VisitTotal code="" />);
    expect(get).not.toHaveBeenCalled();
  });
});
