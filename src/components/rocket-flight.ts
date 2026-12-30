export const ROCKET_FLIGHT_MS = 5000;
export const ROCKET_REST_MS = 10000;
export const ROCKET_ENGINE = { x: 0.315, y: 0.742 };
export type Point = { x: number; y: number };

function bezier(a: Point, b: Point, c: Point, d: Point, t: number): Point {
  const u = 1 - t;
  return {
    x: u ** 3 * a.x + 3 * u * u * t * b.x + 3 * u * t * t * c.x + t ** 3 * d.x,
    y: u ** 3 * a.y + 3 * u * u * t * b.y + 3 * u * t * t * c.y + t ** 3 * d.y,
  };
}

export type FlightPath = [Point, Point, Point, Point];
export const DEFAULT_PATH: FlightPath = [
  { x: 0.5, y: 0.94 },
  { x: 1.15, y: 0.72 },
  { x: -0.15, y: 0.36 },
  { x: 0.7, y: 0.06 },
];

export function flightPoint(progress: number, path: FlightPath = DEFAULT_PATH): Point {
  const t = Math.max(0, Math.min(1, progress));
  // Fast takeoff; retain exit velocity instead of braking to a stop.
  const distance = t * t * (3 - 2 * t) * 0.75 + t * 0.25;
  return bezier(path[0], path[1], path[2], path[3], distance);
}

export function flightAngle(progress: number): number {
  const a = flightPoint(Math.max(0.001, progress - 0.002));
  const b = flightPoint(Math.min(0.999, progress + 0.002));
  return Math.atan2(b.y - a.y, b.x - a.x);
}

export function enginePosition(
  center: Point,
  width: number,
  height: number,
  rotation: number,
): Point {
  const x = (ROCKET_ENGINE.x - 0.5) * width;
  const y = (ROCKET_ENGINE.y - 0.5) * height;
  return {
    x: center.x + x * Math.cos(rotation) - y * Math.sin(rotation),
    y: center.y + x * Math.sin(rotation) + y * Math.cos(rotation),
  };
}
