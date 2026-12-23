import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { VisitTotal } from "./VisitTotal";

describe("the visit total in the footer", () => {
  it.each(["0", "1,234"])("shows %s", (total) => {
    const { container } = render(<VisitTotal total={total} />);
    expect(container).toHaveTextContent(`Site visits: ${total} since December 23, 2026`);
    expect(container.querySelector("a")).toBeNull();
  });
  it("shows nothing when the total is not known", () => {
    expect(render(<VisitTotal total={null} />).container).toBeEmptyDOMElement();
  });
});
