import { describe, expect, it } from "vitest";
import { getOpacity } from "./opacity";

describe("getOpacity", () => {
  it("returns full opacity at t=0s", () => {
    expect(getOpacity(0)).toBe(1);
  });

  it("fades to 80% by 20s", () => {
    expect(getOpacity(20_000)).toBeCloseTo(0.8, 5);
  });

  it("fades to 55% by 55s", () => {
    expect(getOpacity(55_000)).toBeCloseTo(0.55, 5);
  });

  it("fades from 55% to 0% in the final 5s", () => {
    expect(getOpacity(57_500)).toBeCloseTo(0.275, 5);
    expect(getOpacity(59_000)).toBeCloseTo(0.11, 3);
  });

  it("returns 0 at and after 60s", () => {
    expect(getOpacity(60_000)).toBe(0);
    expect(getOpacity(75_000)).toBe(0);
  });
});
