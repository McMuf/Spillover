import { describe, expect, it } from "vitest";
import { counterCode } from "./counterCode";

describe("the GoatCounter setting", () => {
  it.each(["mysite", "MySite", " mysite\n", "mysite.goatcounter.com", "https://mysite.goatcounter.com/", "https://mysite.goatcounter.com/count"])("reads the code from %j", (s) => {
    expect(counterCode(s)).toBe("mysite");
  });
  it("is empty when nothing is set", () => {
    expect([undefined, "", " "].map(counterCode)).toEqual(["", "", ""]);
  });
  it.each(["me@example.com", "my site", "https://example.com/", "mysite.evil.com/", "-", '<script data-goatcounter="x">'])("refuses %j", (s) => {
    expect(counterCode(s)).toBeNull();
  });
});
