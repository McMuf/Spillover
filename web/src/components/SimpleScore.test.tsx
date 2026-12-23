import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { makeClaim } from "../test-utils";
import { CutOffs, Ending } from "./SimpleScore";

const done = { needed: 8, counted: 8, hits: 6, called_it: 6, busted: 2, luck: 37 / 256, result: "called_it" as const };

describe("how a claim ended", () => {
  it("shows the score with its luck line, and the strict verdict on its own line", () => {
    render(<Ending item={makeClaim("clm_a_v1", { status: "Inconclusive", score: done })} />);
    const box = screen.getByTestId("ending");
    expect(box).toHaveTextContent("Called it: 6 of 8");
    expect(box).toHaveTextContent("Luck alone gives 6 or more about 1 time in 7");
    expect(box).toHaveTextContent("Strict test: Not proven yet. Both are true");
  });
  it("shows only the strict verdict where luck is not known", () => {
    render(<Ending item={makeClaim("clm_a_v1", { status: "Supported" })} />);
    expect(screen.getByText("Strong evidence for")).toBeInTheDocument();
    expect(screen.queryByTestId("ending")).toBeNull();
  });
  it("tells a running claim what each score will take", () => {
    const { rerender } = render(<CutOffs item={makeClaim("clm_a_v1", { score: { ...done, counted: 2, hits: 1, result: null } })} />);
    expect(screen.getByTestId("cut-offs")).toHaveTextContent('2 or fewer is "Busted"');
    rerender(<CutOffs item={makeClaim("clm_a_v1", { score: done })} />);
    expect(screen.queryByTestId("cut-offs")).toBeNull();
  });
});
