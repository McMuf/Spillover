import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { DelayedNotice } from "./DelayedNotice";

const now = Date.parse("2026-12-22T22:00:00Z");
const score = { job: "score", last_success: "2026-12-02T17:52:00Z", delayed_after: "2026-12-07T17:52:00Z" };
const ingest = { job: "ingest", last_success: "2026-12-22T21:00:00Z", delayed_after: "2026-12-25T21:00:00Z" };

describe("the delayed notice", () => {
  it("says grading is delayed, and since when, once a job passes its deadline", () => {
    render(<DelayedNotice jobs={[score, ingest]} now={now} />);
    expect(screen.getByRole("status")).toHaveTextContent("Grading is delayed. The last full update was on 2 Dec 2026.");
  });

  it("stays away while the jobs are on time, or when the build could not check", () => {
    const { container, rerender } = render(<DelayedNotice jobs={[ingest]} now={now} />);
    expect(container).toBeEmptyDOMElement();
    rerender(<DelayedNotice jobs={[]} now={now} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("gives no date for a job that has never succeeded", () => {
    render(<DelayedNotice jobs={[{ ...score, last_success: null }]} now={now} />);
    expect(screen.getByRole("status")).not.toHaveTextContent("last full update");
  });
});
