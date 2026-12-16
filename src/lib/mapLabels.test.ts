import { describe, expect, it } from "vitest";
import { placeLabels } from "./mapLabels";

describe("placeLabels", () => {
  it("keeps labels that don't touch at full size and in place", () => {
    const labels = [
      { x: 0, y: 0, width: 100, height: 20 },
      { x: 200, y: 0, width: 100, height: 20 },
    ];
    expect(placeLabels(labels, 4, 4)).toEqual([
      { scale: 1, dy: 0 },
      { scale: 1, dy: 0 },
    ]);
  });

  it("shrinks a label that only just runs into the one before", () => {
    const labels = [
      { x: 0, y: 0, width: 100, height: 20 },
      { x: 100, y: 0, width: 100, height: 20 },
    ];
    expect(placeLabels(labels, 4, 4)[1]).toEqual({ scale: 0.85, dy: 0 });
  });

  it("moves a label up or down when shrinking isn't enough", () => {
    const labels = [
      { x: 0, y: 0, width: 100, height: 20 },
      { x: 10, y: 0, width: 100, height: 20 },
    ];
    expect(placeLabels(labels, 4, 4)[1]).toEqual({ scale: 1, dy: -25 });
  });

  it("leaves out a label that fits nowhere", () => {
    const labels = [
      { x: 0, y: -18, width: 300, height: 20 },
      { x: 0, y: 18, width: 300, height: 20 },
      { x: 0, y: 0, width: 300, height: 20 },
    ];
    expect(placeLabels(labels, 4, 4)[2]).toBeNull();
  });
});
