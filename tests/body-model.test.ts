import { describe, expect, it } from "vitest";
import { estimateBody, type Reading } from "../lib/bodyModel";
import { bodyReference } from "../lib/bodyReference";
import { syntheticCapture } from "../lib/demo";
import { garments, garmentsFor, tailoringCatalog, tailoringMeasurements } from "../lib/tailoring";

const camera = (key: string, value: number, noise = 0.06): Reading => ({ key, value, noise, source: "camera" });
const height: Reading = { key: "height", value: 175, noise: 0.005, source: "profile" };
const man = { heightCm: 175, unit: "cm" as const, gender: "Men" as const };
const find = (rows: { key: string; valueCm: number | null }[], key: string) => rows.find((r) => r.key === key)!.valueCm!;

describe("Body model", () => {
  it("returns realistic proportions from height alone", () => {
    const { values } = estimateBody("Men", [height]);
    expect(values.sleeve.value).toBeGreaterThan(56);
    expect(values.sleeve.value).toBeLessThan(62);
    expect(values.neck.value).toBeGreaterThan(37);
    expect(values.neck.value).toBeLessThan(42);
  });
  it("lowers uncertainty with every reading", () => {
    const a = estimateBody("Men", [height]).values.thigh.spread;
    const b = estimateBody("Men", [height, camera("hip", 100)]).values.thigh.spread;
    const c = estimateBody("Men", [height, camera("hip", 100), { key: "weight", value: 75, noise: 0.02, source: "profile" }]).values.thigh.spread;
    expect(b).toBeLessThan(a);
    expect(c).toBeLessThan(b);
  });
  it("drops a camera reading the rest of the body contradicts, but never a tape value", () => {
    const body = [height, camera("belly", 85), camera("hip", 96)];
    const bad = estimateBody("Men", [...body, camera("chest", 190)]);
    expect(bad.rejected).toEqual(["chest"]);
    expect(bad.values.chest.value).toBeLessThan(110);
    const tape = estimateBody("Men", [...body, { key: "chest", value: 130, noise: 0.008, source: "tape" }]);
    expect(tape.rejected).not.toContain("chest");
    expect(tape.values.chest.value).toBeGreaterThan(125);
  });
  it("refines related measurements from one tape value", () => {
    const readings = [camera("chest", 100), camera("belly", 88), camera("hip", 98)];
    const before = tailoringMeasurements(man, readings, {}).measurements;
    const after = tailoringMeasurements(man, readings, {}, { thigh: 66 }).measurements;
    expect(find(after, "thigh")).toBeCloseTo(66, 0);
    expect(find(after, "knee")).toBeGreaterThan(find(before, "knee"));
    expect(find(after, "inseam")).toBeCloseTo(find(before, "inseam"), -1);
  });
});

describe("Garments", () => {
  it("only asks for measurements that exist for that person", () => {
    const keys = { Men: new Set<string>(), Women: new Set<string>() };
    for (const g of ["Men", "Women"] as const)
      tailoringMeasurements({ ...man, gender: g }, [], {}).measurements.forEach((m) => keys[g].add(m.key));
    for (const g of garments) {
      expect(new Set(g.fields).size, g.name).toBe(g.fields.length);
      for (const f of g.fields) expect(keys[g.for].has(f), `${g.name}: ${f}`).toBe(true);
    }
    expect(keys.Men.has("underbust")).toBe(false);
    expect(keys.Women.size).toBe(tailoringCatalog.length);
    expect(garmentsFor("Unisex")).toHaveLength(garments.length);
  });
  it("keeps lengths and rounds in a sensible order for both", () => {
    for (const gender of ["Men", "Women"] as const) {
      const r = tailoringMeasurements({ ...man, heightCm: gender === "Men" ? 172 : 158, gender }, [], {}).measurements;
      const order = (...k: string[]) => k.slice(1).forEach((x, i) => expect(find(r, x), `${gender} ${k[i]} < ${x}`).toBeGreaterThan(find(r, k[i])));
      order("ankle", "calf", "thigh", "hip");
      order("wrist", "forearm", "bicep", "neck");
      order("inseam", "pantOutseam", "waistToFloor", "fullLength");
      order("elbowLength", "sleeve");
      order("shirtLength", "jacketLength", "kneeLength", "fullLength");
    }
  });
});

describe("Floor reference", () => {
  const turned = () => {
    // Facing the camera, the left shoulder is on the right of the photo.
    const c = syntheticCapture();
    for (let i = 1; i < 33; i++) c.landmarks[i] = { ...c.landmarks[i], x: 1 - c.landmarks[i].x };
    const { width, height: h, data } = c.mask!;
    for (let y = Math.round(0.9 * h); y < 0.97 * h; y++)
      for (let x = Math.round(0.36 * width); x < 0.42 * width; x++) data[y * width + x] = 1;
    return c;
  };
  it("uses the bottom of the feet when facing the camera", () => {
    expect(bodyReference(turned()).heel).toBeCloseTo(0.97, 2);
    expect(bodyReference(syntheticCapture()).heel).toBeCloseTo(0.94, 2);
  });
  it("ignores an outline that runs on into the floor", () => {
    const c = turned(), { width, height: h, data } = c.mask!;
    for (let y = Math.round(0.9 * h); y < h; y++) for (let x = 0; x < width; x++) data[y * width + x] = 1;
    c.landmarks[29].y = c.landmarks[30].y = 0.85;
    expect(bodyReference(c).heel).toBeCloseTo(0.85, 2);
  });
});
