import { describe, expect, it } from 'vitest';
import { isNight, nightFeatureCollection, nightRings, sunPosition } from './solar-night';

/** Ray-casting point-in-polygon on lng/lat, good enough for strips 30° wide. */
function inside(lng: number, lat: number, ring: [number, number][]): boolean {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if ((yi > lat) !== (yj > lat) && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
}
const shaded = (lng: number, lat: number, at: Date) => nightRings(at).some(r => inside(lng, lat, r));

const WINTER_EVENING = new Date(Date.UTC(2026, 11, 10, 22, 10)); // when the wedges were reported
const SUMMER_NOON = new Date(Date.UTC(2026, 5, 21, 12, 0));

describe('night side', () => {
  it('puts the sun where it should be', () => {
    const w = sunPosition(WINTER_EVENING);
    expect(w.declination).toBeLessThan(-22);
    expect(w.subsolarLng).toBeCloseTo(-152.5, 0);
    expect(sunPosition(SUMMER_NOON).declination).toBeGreaterThan(23);
  });

  it('shades exactly the places where the sun is down, away from the terminator itself', () => {
    for (const at of [WINTER_EVENING, SUMMER_NOON, new Date(Date.UTC(2026, 2, 20, 6, 0))]) {
      for (let lng = -175; lng <= 175; lng += 10) {
        for (let lat = -75; lat <= 75; lat += 10) {
          const { declination, subsolarLng } = sunPosition(at);
          const r = Math.PI / 180;
          const cz = Math.sin(lat * r) * Math.sin(declination * r) + Math.cos(lat * r) * Math.cos(declination * r) * Math.cos((lng - subsolarLng) * r);
          if (Math.abs(cz) < 0.08) continue; // within a few degrees of the line, either answer is fine
          expect(shaded(lng, lat, at), `${lng},${lat} at ${at.toISOString()}`).toBe(isNight(lng, lat, at));
        }
      }
    }
  });

  it('builds small closed polygons — no ring spans the world or touches a pole', () => {
    const rings = nightRings(WINTER_EVENING);
    expect(rings).toHaveLength(12);
    for (const ring of rings) {
      expect(ring[0]).toEqual(ring[ring.length - 1]);
      const lngs = ring.map(p => p[0]);
      expect(Math.max(...lngs) - Math.min(...lngs)).toBeLessThanOrEqual(30);
      for (const [lng, lat] of ring) {
        expect(Number.isFinite(lng) && Number.isFinite(lat)).toBe(true);
        expect(Math.abs(lat)).toBeLessThan(90);
      }
      for (let i = 1; i < ring.length; i++) {
        const [a, b] = [ring[i - 1], ring[i]];
        expect(Math.abs(a[0] - b[0]) <= 2 && Math.abs(a[1] - b[1]) <= 85, `edge ${a} → ${b}`).toBe(true);
      }
    }
  });

  it('stays finite at an equinox, when the terminator stands vertical', () => {
    const fc = nightFeatureCollection(new Date(Date.UTC(2026, 2, 20, 0, 0)));
    for (const poly of fc.features[0].geometry.coordinates) for (const [lng, lat] of poly[0]) expect(Number.isFinite(lng + lat)).toBe(true);
  });
});
