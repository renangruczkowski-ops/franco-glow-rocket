import { describe, expect, it } from "vitest";
import { enginePosition, flightPoint, ROCKET_FLIGHT_MS, ROCKET_REST_MS } from "./rocket-flight";

describe("rocket flight geometry", () => {
  it("uses the requested five second flight", () => {
    expect(ROCKET_FLIGHT_MS).toBe(5000);
  });
  it("waits ten seconds between flights, including effect dissipation", () => {
    expect(ROCKET_REST_MS).toBe(10000);
    expect(ROCKET_FLIGHT_MS + ROCKET_REST_MS).toBe(15000);
  });
  it("keeps the S inside its decorative lane with continuous movement", () => {
    let previous = flightPoint(0);
    let left = false;
    let right = false;
    for (let i = 1; i <= 1000; i++) {
      const point = flightPoint(i / 1000);
      expect(point.x).toBeGreaterThan(0);
      expect(point.x).toBeLessThan(1);
      expect(Math.hypot(point.x - previous.x, point.y - previous.y)).toBeLessThan(0.01);
      left ||= point.x < 0.48;
      right ||= point.x > 0.6;
      previous = point;
    }
    expect(left && right).toBe(true);
  });
  it("rotates the emission origin with the unchanged rocket", () => {
    const center = { x: 200, y: 100 };
    expect(enginePosition(center, 100, 80, 0)).toEqual({ x: 181.5, y: 119.36 });
    const rotated = enginePosition(center, 100, 80, Math.PI / 2);
    expect(rotated.x).toBeCloseTo(180.64);
    expect(rotated.y).toBeCloseTo(81.5);
  });
});
