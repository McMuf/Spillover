import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { AreaChart, areaPaths } from "./AreaChart";
import { drawn, MiniBars } from "./MiniBars";
import { identiconCells, Identicon } from "./Identicon";

describe("area chart", () => {
  it("draws nothing for fewer than two points and stays inside its box", () => {
    expect(areaPaths([1], 100, 30).line).toBe("");
    const { line } = areaPaths([1, 5, 3, 9], 100, 30);
    const nums = (line.match(/-?\d+(\.\d+)?/g) ?? []).map(Number);
    expect(nums.every((n) => n >= 0 && n <= 100)).toBe(true);
  });

  it("is decoration with no gradient, drawn as a line with a live dot", () => {
    const { container } = render(<AreaChart values={[1, 2, 3]} markIndex={1} />);
    expect(container.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
    expect(container.querySelector("linearGradient, radialGradient")).toBeNull();
    expect(container.querySelector("line")).not.toBeNull();
  });
});

describe("mini bars", () => {
  it("draws the latest events and says so when older ones are left out", () => {
    const { container } = render(<MiniBars bars={Array.from({ length: 60 }, (_, i) => ({ level: i / 60, over: i > 30 }))} />);
    expect(container.querySelectorAll('[data-testid="mini-bars"] > span.flex-1')).toHaveLength(46);
    expect(drawn(60)).toBe("Latest 46 of 60 past events");
    expect(drawn(46)).toBe("46 past events");
  });
});

describe("identicon", () => {
  it("is deterministic, mirrored and different per handle", () => {
    const a = identiconCells("McMuf");
    expect(identiconCells("McMuf")).toEqual(a);
    for (const row of a) expect(row[0]).toBe(row[4]);
    expect(identiconCells("someone-else")).not.toEqual(a);
  });

  it("renders no text, so it never leaks a handle twice", () => {
    const { container } = render(<Identicon handle="McMuf" />);
    expect(container.textContent).toBe("");
  });
});
