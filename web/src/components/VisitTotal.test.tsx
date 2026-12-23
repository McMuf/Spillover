import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { VisitTotal } from "./VisitTotal";

const reply = (body: unknown, ok = true) => {
  const get = vi.fn((_url: string) => Promise.resolve({ ok, json: () => Promise.resolve(body) }));
  vi.stubGlobal("fetch", get);
  return get;
};

describe("the visit total", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("shows how many visits the site has had", async () => {
    const get = reply({ count: "1,234", count_unique: "1,234" });
    const { container } = render(<VisitTotal code="mysite" />);
    expect(await screen.findByText("1,234")).toBeInTheDocument();
    expect(container).toHaveTextContent("1,234 visits since December 23, 2026");
    expect(get.mock.calls).toEqual([["https://mysite.goatcounter.com/counter/visit.json?start=2026-12-23"]]);
  });

  it("says visit for one", async () => {
    reply({ count: "1" });
    const { container } = render(<VisitTotal code="mysite" />);
    await screen.findByText("1");
    expect(container).toHaveTextContent("1 visit since");
  });

  it.each([
    ["the public count is switched off", {}, false],
    ["the reply is not a number", { count: "<b>9</b>" }, true],
    ["the reply is empty", {}, true],
  ])("shows nothing when %s", async (_why, body, ok) => {
    const get = reply(body, ok);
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
