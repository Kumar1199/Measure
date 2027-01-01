import type { CaptureSet, Gender, Measurement, Profile, Ratios } from "./types";
import { estimateBody, type Reading } from "./bodyModel";
import { defaultPoints } from "./measurementCatalog";

type Body = (key: string) => { value: number; spread: number };
type Field = {
  key: string; name: string; category: Measurement["category"]; guide: string;
  /** Camera readings or ratios that count as having seen this part. */
  seen?: string[];
  rule?: string;
  get: (b: Body, r: Ratios, g: Gender) => { value: number; spread: number };
};

// Survey biceps are flexed. A relaxed arm is a few percent smaller.
const FLEXED = 1.07;
// The pose model puts joints inside the body. These factors turn joint distances
// into tape lengths. They come from rendered bodies compared with the survey, and
// agree with the one real tape comparison available (1.19 and 1.37).
export const JOINTS_TO_SHOULDER = 1.19, JOINTS_TO_SLEEVE = 1.32;

// Real torsos are fuller than an ellipse of the same width and depth. In the survey
// seats measure 9% and waists 5-6% more than the ellipse. Rendered bodies give 6% for
// the seat, 9% for the chest and a little under 0 for the navel, so these are midpoints.
const FULLER = { chest: 1.08, belly: 1.03, hip: 1.08 };

const scaled = (key: string, f = 1, extra = 0) => (b: Body) => {
  const { value, spread } = b(key);
  return { value: value * f, spread: Math.hypot(spread * f, value * f * extra) };
};
const minus = (a: string, c: string) => (b: Body) => ({ value: b(a).value - b(c).value, spread: Math.hypot(b(a).spread, b(c).spread) });
const ratio = (key: string, name: keyof Ratios, usual: (g: Gender) => number) => (b: Body, r: Ratios, g: Gender) =>
  scaled(key, r[name] ?? usual(g), r[name] ? 0.02 : 0.05)(b);

export const tailoringCatalog: Field[] = [
  { key: "neck", name: "Neck round", category: "upper", get: scaled("neck"), guide: "Around the neck where the collar sits. Keep one finger inside the tape." },
  { key: "neckBase", name: "Neck base round", category: "upper", get: scaled("neckBase"), guide: "Around the lowest part of the neck, where a round neckline sits." },
  { key: "shoulder", name: "Shoulder", category: "upper", get: scaled("shoulder"), seen: ["shoulder"], guide: "Across the back from one shoulder tip to the other." },
  { key: "shoulderSeam", name: "Shoulder seam", category: "upper", get: scaled("shoulderSeam"), guide: "From the side of the neck to the shoulder tip, on one side." },
  { key: "acrossBack", name: "Across back", category: "upper", get: scaled("acrossBack"), guide: "Across the back between the two armpit folds, arms relaxed." },
  { key: "chest", name: "Chest / bust", category: "upper", get: scaled("chest"), seen: ["chest"], guide: "Around the fullest part of the chest or bust, tape level, breathing normally." },
  { key: "underbust", name: "Under bust", category: "upper", get: ratio("chest", "underbust", (g) => (g === "Women" ? 0.86 : 0.94)), seen: ["underbust"], guide: "Around the ribs, directly under the bust." },
  { key: "naturalWaist", name: "Natural waist", category: "upper", get: ratio("belly", "naturalWaist", (g) => (g === "Women" ? 0.9 : 0.97)), seen: ["naturalWaist"], guide: "Around the narrowest part of the torso. Bend sideways to find the crease." },
  { key: "belly", name: "Belly / navel", category: "upper", get: scaled("belly"), seen: ["belly"], guide: "Around the body at the navel, breathing normally." },
  { key: "armhole", name: "Armhole round", category: "upper", get: scaled("chest", 0.46, 0.05), rule: "Drafting rule: 46% of the chest.", guide: "From the shoulder tip, under the arm and back to the tip." },
  { key: "bicep", name: "Upper arm", category: "upper", get: scaled("bicepFlexed", 1 / FLEXED), seen: ["bicepFlexed"], guide: "Around the fullest part of the relaxed upper arm." },
  { key: "forearm", name: "Forearm", category: "upper", get: scaled("forearm"), guide: "Around the fullest part of the forearm, fist closed." },
  { key: "wrist", name: "Wrist", category: "upper", get: scaled("wrist"), seen: ["wrist"], guide: "Around the wrist bone, without a watch." },
  { key: "hand", name: "Hand round", category: "upper", get: scaled("hand"), guide: "Around the knuckles without the thumb. A cuff without an opening must be larger than this." },
  { key: "sleeve", name: "Sleeve, full", category: "upper", get: scaled("sleeve"), seen: ["sleeve"], guide: "From the shoulder tip to the wrist bone, along the arm." },
  { key: "elbowLength", name: "Sleeve, to elbow", category: "upper", get: scaled("elbowLength"), guide: "From the shoulder tip to the bent elbow." },

  { key: "waist", name: "Trouser waist", category: "lower", get: ratio("belly", "waist", () => 1), seen: ["waist"], guide: "Around the level where the waistband will sit." },
  { key: "hip", name: "Hip / seat", category: "lower", get: scaled("hip"), seen: ["hip"], guide: "Around the fullest part of the seat, feet together, pockets empty." },
  { key: "thigh", name: "Thigh", category: "lower", get: scaled("thigh"), seen: ["thigh"], guide: "Around the upper leg just below the crotch." },
  { key: "knee", name: "Knee", category: "lower", get: scaled("knee"), guide: "Around the leg just above the kneecap." },
  { key: "calf", name: "Calf", category: "lower", get: scaled("calf"), seen: ["calf"], guide: "Around the fullest part of the lower leg." },
  { key: "ankle", name: "Ankle", category: "lower", get: scaled("ankle"), guide: "Around the narrowest part above the ankle bone." },
  { key: "heelRound", name: "Heel round", category: "lower", get: scaled("heelRound"), guide: "Around the heel and the top of the foot. A tight hem must pass over this." },
  { key: "rise", name: "Rise", category: "lower", get: minus("waistHeight", "crotchHeight"), guide: "Sit on a hard chair and measure from the waistband down to the seat, at the side." },
  { key: "crotchLength", name: "Crotch length", category: "lower", get: scaled("crotchLength"), guide: "From the front of the waist, between the legs, to the back of the waist." },

  { key: "napeToWaist", name: "Back length to waist", category: "full", get: scaled("napeToWaist"), guide: "From the bone at the base of the neck down the back to the waist." },
  { key: "shoulderToBust", name: "Shoulder to bust", category: "full", get: minus("napeHeight", "chestHeight"), guide: "From the side of the neck down to the bust point." },
  { key: "bustSpan", name: "Bust point gap", category: "full", get: scaled("chest", 0.2, 0.08), rule: "Drafting rule: one fifth of the bust.", guide: "Between the two bust points." },
  { key: "shirtLength", name: "Shirt / top length", category: "full", get: minus("napeHeight", "crotchHeight"), guide: "From the base of the neck to the hem. Ends at the crotch. Change it to taste." },
  { key: "jacketLength", name: "Jacket length", category: "full", get: scaled("napeHeight", 0.5), rule: "Classic rule: half of the height from the neck to the floor.", guide: "From the base of the neck to the jacket hem, which should cover the seat." },
  { key: "kneeLength", name: "Length to knee", category: "full", get: minus("napeHeight", "kneeHeight"), guide: "From the base of the neck to the middle of the knee, for kurtas and dresses." },
  { key: "fullLength", name: "Full length", category: "full", get: scaled("napeHeight"), guide: "From the base of the neck to the floor, for gowns." },
  { key: "waistToKnee", name: "Waist to knee", category: "full", get: minus("waistHeight", "kneeHeight"), guide: "From the waist to the middle of the knee, at the side." },
  { key: "waistToFloor", name: "Waist to floor", category: "full", get: scaled("waistHeight"), guide: "From the waist to the floor, barefoot. Add heel height for a lehenga." },
  { key: "pantOutseam", name: "Trouser length", category: "full", get: minus("waistHeight", "ankleHeight"), guide: "From the waistband down the outside of the leg to the ankle bone." },
  { key: "inseam", name: "Inside leg", category: "full", get: minus("crotchHeight", "ankleHeight"), guide: "From the crotch down the inside of the leg to the ankle bone." },
];

const top = ["shoulder", "chest", "belly", "hip", "armhole", "bicep", "sleeve", "wrist"];
const womensTop = ["shoulder", "shoulderSeam", "acrossBack", "neckBase", "chest", "underbust", "naturalWaist", "shoulderToBust", "bustSpan", "armhole", "bicep"];
const legs = ["waist", "hip", "rise", "crotchLength", "thigh", "knee", "calf"];
export const garments: { key: string; name: string; for: "Men" | "Women"; fields: string[] }[] = [
  { key: "shirt", name: "Shirt", for: "Men", fields: ["neck", ...top, "acrossBack", "shirtLength"] },
  { key: "trousers", name: "Trousers / jeans", for: "Men", fields: [...legs, "ankle", "pantOutseam", "inseam"] },
  { key: "suit", name: "Suit / blazer", for: "Men", fields: ["neck", ...top, "acrossBack", "shoulderSeam", "napeToWaist", "jacketLength"] },
  { key: "waistcoat", name: "Waistcoat", for: "Men", fields: ["shoulder", "chest", "belly", "hip", "armhole", "acrossBack", "napeToWaist"] },
  { key: "kurta", name: "Kurta", for: "Men", fields: ["neck", ...top, "kneeLength"] },
  { key: "sherwani", name: "Sherwani", for: "Men", fields: ["neck", ...top, "acrossBack", "napeToWaist", "kneeLength"] },
  { key: "pyjama", name: "Pyjama / churidar", for: "Men", fields: [...legs, "ankle", "heelRound", "pantOutseam", "inseam"] },
  { key: "blouse", name: "Saree blouse", for: "Women", fields: [...womensTop, "elbowLength", "napeToWaist"] },
  { key: "kurti", name: "Kurti / kameez", for: "Women", fields: [...womensTop, "belly", "hip", "sleeve", "wrist", "hand", "kneeLength"] },
  { key: "salwar", name: "Salwar / churidar", for: "Women", fields: [...legs, "ankle", "heelRound", "pantOutseam", "inseam"] },
  { key: "lehenga", name: "Lehenga / skirt", for: "Women", fields: ["naturalWaist", "waist", "hip", "waistToKnee", "waistToFloor"] },
  { key: "gown", name: "Dress / gown", for: "Women", fields: [...womensTop, "belly", "hip", "sleeve", "wrist", "napeToWaist", "kneeLength", "fullLength"] },
  { key: "womenShirt", name: "Shirt / top", for: "Women", fields: ["neck", ...womensTop, "hip", "sleeve", "wrist", "shirtLength"] },
  { key: "womenTrousers", name: "Trousers / jeans", for: "Women", fields: [...legs, "ankle", "pantOutseam", "inseam"] },
  { key: "womenBlazer", name: "Blazer", for: "Women", fields: [...womensTop, "hip", "sleeve", "wrist", "napeToWaist", "jacketLength"] },
];
export const garmentsFor = (g: Gender) => garments.filter((x) => g === "Unisex" || x.for === g);

const womenOnly = new Set(["underbust", "shoulderToBust", "bustSpan"]);
const tapeKey: Record<string, [string, number]> = { bicep: ["bicepFlexed", FLEXED], waist: ["", 1] };

/** Every tailoring measurement, from whatever readings there are. Tape values refine the rest. */
export function tailoringMeasurements(profile: Profile, readings: Reading[], ratios: Ratios, tape: Record<string, number> = {}) {
  const taped = Object.entries(tape).map(([key, v]): Reading => {
    const [to, f] = tapeKey[key] ?? [key, 1];
    return { key: to, value: v * f, noise: 0.008, source: "tape" };
  });
  const all: Reading[] = [
    { key: "height", value: profile.heightCm, noise: 0.005, source: "profile" },
    ...(profile.weightKg ? [{ key: "weight", value: profile.weightKg, noise: 0.02, source: "profile" as const }] : []),
    ...readings.filter((r) => !taped.some((t) => t.key === r.key)), ...taped,
  ];
  const { values, rejected } = estimateBody(profile.gender, all);
  const seen = new Set([...readings.map((r) => r.key).filter((k) => !rejected.includes(k)), ...Object.keys(ratios)]);
  const measurements = tailoringCatalog
    .filter((f) => profile.gender !== "Men" || !womenOnly.has(f.key))
    .map((f, i): Measurement => {
      const { value, spread } = f.get((k) => values[k], ratios, profile.gender);
      const basis = f.rule ? "rule" : f.seen?.some((k) => seen.has(k)) ? "camera" : "body";
      return {
        id: i + 1, key: f.key, name: f.name, category: f.category, valueCm: value, status: "estimate", basis,
        // 1.28 standard deviations hold 80% of people; widened because a home scan is less controlled.
        rangeCm: spread * 1.28 * 1.2,
        method: f.rule ?? (basis === "camera"
          ? "Seen by the camera and checked against the rest of your body."
          : "Worked out from your height and the parts the camera saw."),
      };
    });
  return { measurements, rejected };
}

export function measureBody(captures: CaptureSet, profile: Profile, rows: Measurement[]) {
  const raw = (key: string) => rows.find((r) => r.key === key)?.valueCm ?? null;
  const readings: Reading[] = [], ratios: Ratios = {};
  const add = (key: string, value: number | null, noise: number) => {
    if (value !== null && Number.isFinite(value) && value > 0) readings.push({ key, value, noise, source: "camera" });
  };
  const fuller = (key: keyof typeof FULLER) => { const v = raw(key); return v && v * FULLER[key]; };
  add("chest", fuller("chest"), 0.06);
  add("belly", fuller("belly"), 0.06);
  add("hip", fuller("hip"), 0.05);
  add("thigh", raw("thigh"), 0.08);
  add("calf", raw("calf"), 0.1);
  const bicep = raw("bicep"), width = raw("jointWidth"), arm = raw("jointArm");
  add("bicepFlexed", bicep && bicep * FLEXED, 0.1);
  add("wrist", raw("wrist"), 0.12);
  // The neck outline includes jaw, hair and collar, so neck comes from the body model.
  // A point that was moved by hand is a deliberate reading of its own.
  const moved = (view: "back" | "arm") => {
    const p = captures[view].points, d = p && defaultPoints(captures[view], view);
    return !!p && Object.keys(p).some((k) => Math.hypot(p[k].x - d![k].x, p[k].y - d![k].y) > 0.002);
  };
  if (moved("back")) add("shoulder", raw("shoulder"), 0.04);
  else add("shoulder", width && width * JOINTS_TO_SHOULDER, 0.06);
  if (moved("arm")) add("sleeve", raw("sleeve"), 0.04);
  else add("sleeve", arm && arm * JOINTS_TO_SLEEVE, 0.06);
  const part = (name: keyof Ratios, of: string, lo: number, hi: number) => {
    const a = raw(name), b = raw(of);
    if (a && b && a / b > lo && a / b < hi) ratios[name] = a / b;
  };
  part("waist", "belly", 0.85, 1.15);
  part("naturalWaist", "belly", 0.72, 1.1);
  part("underbust", "chest", 0.72, 1.02);
  return { ...tailoringMeasurements(profile, readings, ratios), readings, ratios };
}
