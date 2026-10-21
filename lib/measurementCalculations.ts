import type {
  Capture,
  CaptureSet,
  View,
  Point,
  Measurement,
  Profile,
  ScanResult,
} from "./types";
import { defaultPoints, measurementCatalog } from "./measurementCatalog";
import { bodyReference } from "./bodyReference";
import { defaultLevels, median, torsoAnchors } from "./captureQuality";

function reviewedPoint(c: Capture, key: string, view: View): Point {
  return c.points?.[key] ?? defaultPoints(c, view)[key];
}

function singleMeasurements(
  captures: CaptureSet,
  profile: Profile,
): Measurement[] {
  const { front, side, back, arm } = captures;
  const pair = assessCapturePair(front, side, profile.heightCm);
  const scale = (c: Capture, isSide = false) =>
    calibrate(c, profile.heightCm, isSide).scale;
  const length = (c: Capture, a: Point, b: Point, isSide = false) =>
    Math.hypot((a.x - b.x) * c.width, (a.y - b.y) * c.height) *
    scale(c, isSide);
  const circumference = (key: "chest" | "belly" | "waist" | "hip") => {
    if (pair.severeMismatch) return null;
    const widths = [front, side].map((c, i) => {
      const { shoulder, hip } = torsoAnchors(c, i === 1);
      const t = (c.levels ?? defaultLevels)[key];
      const y = shoulder.y + (hip.y - shoulder.y) * t;
      const x = shoulder.x + (hip.x - shoulder.x) * t;
      const slice = robustContourSlice(c, y, x);
      if (!slice || (i === 1 && armObscuresSlice(c, y, slice))) return null;
      return (slice.right - slice.left) * c.width * scale(c, i === 1);
    });
    return widths[0] && widths[1]
      ? ellipsePerimeter(widths[0], widths[1])
      : null;
  };
  const backA = reviewedPoint(back, "shoulderA", "back"),
    backB = reviewedPoint(back, "shoulderB", "back");
  const a = reviewedPoint(arm, "shoulder", "arm"),
    e = reviewedPoint(arm, "elbow", "arm"),
    w = reviewedPoint(arm, "wrist", "arm");
  const sideTorso = torsoAnchors(side, true);
  const waistband = (side.levels ?? defaultLevels).waist;
  const waistbandPoint = {
    x:
      sideTorso.shoulder.x +
      (sideTorso.hip.x - sideTorso.shoulder.x) * waistband,
    y:
      sideTorso.shoulder.y +
      (sideTorso.hip.y - sideTorso.shoulder.y) * waistband,
  };
  // A selected hem is a design decision; only its projected length is estimated.
  const values: Record<string, number | null> = {
    neck: null,
    chest: circumference("chest"),
    shoulder: length(back, backA, backB),
    sleeve: length(arm, a, e) + length(arm, e, w),
    bicep: null,
    wrist: null,
    belly: circumference("belly"),
    hip: circumference("hip"),
    jacketLength:
      Math.abs(
        reviewedPoint(front, "neck", "front").y -
          reviewedPoint(front, "jacketHem", "front").y,
      ) *
      front.height *
      scale(front),
    pantOutseam:
      Math.abs(waistbandPoint.y - reviewedPoint(side, "pantHem", "side").y) *
      side.height *
      scale(side, true),
    thigh: null,
    waist: circumference("waist"),
  };
  const methods: Record<string, string> = {
    neck: "Tape required: full-body neck contours are too small and collar-obscured for reliable circumference.",
    bicep:
      "Tape required: one front diameter does not establish upper-arm circumference.",
    wrist:
      "Tape required: full-body images cannot resolve wrist circumference reliably.",
    thigh:
      "Tape required: overlapping legs do not provide independent thigh depth.",
    shoulder:
      "Reviewed back shoulder tips; straight image-plane span, not a surface tape path.",
    sleeve:
      "Reviewed shoulder–elbow–cuff path in the dedicated sleeve view; projection can shorten an arm angled toward the camera.",
    jacketLength:
      "User-selected jacket hem from side-neck/high-shoulder point. Vertical projection; verify over-chest tape length.",
    pantOutseam:
      "Reviewed trouser waistband to selected hem. Vertical projection, not curved side-seam length.",
  };
  return measurementCatalog.map((item, index) => {
    const value = values[item.key];
    const valid = value !== null && Number.isFinite(value) && value > 0;
    return {
      id: index + 1,
      key: item.key,
      name: item.name,
      category: item.category,
      valueCm: valid ? value : null,
      status: valid ? "estimate" : "manual",
      method:
        methods[item.key] ??
        "Reviewed matching front and side levels; robust contours with an ellipse approximation. " +
          (!valid
            ? "Unclear contour, arm overlap or mismatched views: enter a tape measurement. "
            : "") +
          (pair.reviewRequired
            ? "View calibration differs; confirm with a tape."
            : "Confirm with a tape before cutting."),
    };
  });
}

export function validateReview(captures: CaptureSet) {
  for (const view of ["front", "side", "back", "arm"] as const) {
    const c = captures[view];
    if (!c) throw new Error(`Capture the ${view} view before calculating.`);
    const levels = c.levels ?? defaultLevels;
    if (
      !Object.values(levels).every(
        (v) => Number.isFinite(v) && v >= 0.05 && v <= 1.4,
      ) ||
      levels.chest >= levels.belly ||
      levels.chest >= levels.waist ||
      levels.belly >= levels.hip ||
      levels.waist >= levels.hip
    )
      throw new Error(
        "Chest must be above belly and waistband, and both must be above hips. Belly and waistband may be at different heights.",
      );
    if (
      c.points &&
      Object.values(c.points).some(
        (p) => ![p.x, p.y].every((v) => Number.isFinite(v) && v > 0 && v < 1),
      )
    )
      throw new Error("Keep all reviewed endpoints inside the photograph.");
  }
  const f = captures.front,
    s = captures.side;
  if (
    reviewedPoint(f, "jacketHem", "front").y <=
    reviewedPoint(f, "neck", "front").y
  )
    throw new Error("Place the jacket hem below the side-neck point.");
  const t = torsoAnchors(s, true);
  if (
    reviewedPoint(s, "pantHem", "side").y <=
    t.shoulder.y + (t.hip.y - t.shoulder.y) * (s.levels ?? defaultLevels).waist
  )
    throw new Error("Place the trouser hem below the waistband.");
}

// Transfer reviewed endpoint corrections relative to this observation's pose,
// rather than applying fixed pixel positions to every frame in the burst.
function observation(c: Capture, index: number, view: View): Capture {
  const frame = c.samples?.[index] ?? c;
  const out: Capture = {
    ...frame,
    image: "",
    levels: c.levels,
    heightOffsets: c.heightOffsets,
  };
  if (c.points) {
    const original = defaultPoints(c, view),
      current = defaultPoints(out, view);
    out.points = Object.fromEntries(
      Object.entries(c.points).map(([key, p]) => [
        key,
        {
          x: current[key].x + p.x - original[key].x,
          y: current[key].y + p.y - original[key].y,
        },
      ]),
    );
  }
  return out;
}

export function calculateMeasurements(
  captures: CaptureSet,
  profile: Profile,
): Measurement[] {
  validateReview(captures);
  const base = singleMeasurements(captures, profile);
  const count = Math.min(
    ...Object.values(captures).map((c) => c.samples?.length ?? 0),
  );
  if (count < 3) return base;
  const observations = Array.from({ length: count }, (_, i) => {
    try {
      return singleMeasurements(
        Object.fromEntries(
          Object.entries(captures).map(([view, c]) => [
            view,
            observation(c, i, view as View),
          ]),
        ) as CaptureSet,
        profile,
      );
    } catch {
      return [];
    }
  });
  return base.map((row) => {
    if (row.valueCm === null) return row;
    const values = observations
      .map((rows) => rows.find((r) => r.key === row.key)?.valueCm)
      .filter(
        (v): v is number => v !== null && v !== undefined && Number.isFinite(v),
      );
    if (values.length < Math.ceil(count * 0.7))
      return {
        ...row,
        valueCm: null,
        status: "manual" as const,
        method: "Too few clear observations. " + row.method,
      };
    const center = median(values);
    if (
      median(values.map((v) => Math.abs(v - center))) >
      Math.max(0.5, center * 0.025)
    )
      return {
        ...row,
        valueCm: null,
        status: "manual" as const,
        method:
          "Measurement varied during the hold. Confirm with a tape. " +
          row.method,
      };
    return {
      ...row,
      valueCm: center,
      method:
        `Median of ${values.length} observations; stability does not establish accuracy. ` +
        row.method,
    };
  });
}

export function confirmMeasurement(
  row: Measurement,
  tapeValueCm: number,
): Measurement {
  if (!Number.isFinite(tapeValueCm) || tapeValueCm <= 0 || tapeValueCm > 300)
    throw new Error("Enter a measurement between 0 and 300 cm.");
  const estimate =
    row.cameraEstimateCm !== undefined
      ? row.cameraEstimateCm
      : row.status === "estimate"
        ? row.valueCm
        : null;
  return {
    ...row,
    valueCm: tapeValueCm,
    cameraEstimateCm: estimate,
    tapeValueCm,
    differenceCm: estimate === null ? null : estimate - tapeValueCm,
    status: "reference",
    method:
      "Tape / user-entered value. Original camera estimate retained separately for comparison.",
  };
}

export function createResult(
  captures: CaptureSet,
  profile: Profile,
): ScanResult {
  const { front, side } = captures;
  const { relativeDifference, reviewRequired, severeMismatch, message } =
    assessCapturePair(front, side, profile.heightCm);
  return {
    measurements: calculateMeasurements(captures, profile),
    profile,
    capturedAt: new Date().toISOString(),
    demo: false,
    calibration: {
      relativeDifference,
      reviewRequired,
      severeMismatch,
      message,
      observations: {
        front: front.samples?.length ?? 1,
        side: side.samples?.length ?? 1,
      },
      reviewedLevels: { front: front.levels, side: side.levels },
      heightOffsets: { front: front.heightOffsets, side: side.heightOffsets },
      views: Object.fromEntries(
        Object.entries(captures).map(([view, c]) => [
          view,
          {
            observations: c.samples?.length ?? 1,
            levels: c.levels,
            points: c.points,
            heightOffsets: c.heightOffsets,
          },
        ]),
      ),
    },
  };
}

export function ellipsePerimeter(width: number, depth: number): number {
  if (![width, depth].every((v) => Number.isFinite(v) && v > 0))
    throw new Error("Ellipse dimensions must be positive.");
  const a = width / 2,
    b = depth / 2;
  return Math.PI * (3 * (a + b) - Math.sqrt((3 * a + b) * (a + 3 * b)));
}
export function convert(valueCm: number, unit: "in" | "cm") {
  return unit === "in" ? valueCm / 2.54 : valueCm;
}

// Locate only the contiguous foreground run nearest the landmark seed. This avoids
// adding the separated arms to torso breadths or both legs to thigh breadths.
export function contourSlice(
  capture: Capture,
  y: number,
  seedX: number,
  threshold = 0.65,
): { left: number; right: number } | null {
  const mask = capture.mask;
  if (!mask || y <= 0 || y >= 1) return null;
  const row = Math.round(y * (mask.height - 1));
  const seed = Math.round(seedX * (mask.width - 1));
  const runs: { left: number; right: number }[] = [];
  let start = -1;
  for (let x = 0; x <= mask.width; x++) {
    const inside =
      x < mask.width && mask.data[row * mask.width + x] >= threshold;
    if (inside && start < 0) start = x;
    if (!inside && start >= 0) {
      if (x - start >= 3) runs.push({ left: start, right: x - 1 });
      start = -1;
    }
  }
  const run = runs.sort(
    (a, b) =>
      Math.abs((a.left + a.right) / 2 - seed) -
      Math.abs((b.left + b.right) / 2 - seed),
  )[0];
  if (
    !run ||
    seed < run.left - mask.width * 0.025 ||
    seed > run.right + mask.width * 0.025 ||
    run.left <= 1 ||
    run.right >= mask.width - 2
  )
    return null;
  return { left: run.left / mask.width, right: run.right / mask.width };
}

// Use neighboring rows and reject uncertain mask boundaries. One stray row
// should not inflate a circumference or determine the maximum hip slice.
export function robustContourSlice(c: Capture, y: number, seedX: number) {
  if (!c.mask) return null;
  const slices = [-2, -1, 0, 1, 2].map((offset) =>
    contourSlice(c, y + offset / c.mask!.height, seedX),
  );
  const good = slices.filter((s): s is NonNullable<typeof s> => s !== null);
  if (good.length < 4) return null;
  const left = median(good.map((s) => s.left)),
    right = median(good.map((s) => s.right));
  const widths = good.map((s) => s.right - s.left);
  const sorted = [...widths].sort((a, b) => a - b);
  if (sorted[sorted.length - 2] - sorted[1] > (right - left) * 0.12)
    return null;
  const loose = contourSlice(c, y, seedX, 0.5),
    strict = contourSlice(c, y, seedX, 0.8);
  if (
    !loose ||
    !strict ||
    loose.right - loose.left - (strict.right - strict.left) >
      (right - left) * 0.12
  )
    return null;
  return { left, right };
}

export function armObscuresSlice(
  c: Capture,
  y: number,
  slice: { left: number; right: number },
) {
  const { crown, heel } = bodyReference(c, true);
  const radius = (((heel ?? 1) - (crown ?? 0)) * 0.025 * c.height) / c.width;
  return [
    [11, 13],
    [13, 15],
    [12, 14],
    [14, 16],
  ].some(([a, b]) => {
    const p = c.landmarks[a],
      q = c.landmarks[b];
    if (
      Math.min(p.visibility, q.visibility) < 0.55 ||
      Math.abs(q.y - p.y) < 0.001
    )
      return false;
    const t = (y - p.y) / (q.y - p.y);
    if (t < 0.15 || t > 1) return false;
    const x = p.x + (q.x - p.x) * t;
    return (
      Math.min(Math.abs(x - slice.left), Math.abs(x - slice.right)) < radius
    );
  });
}
export function calibrate(c: Capture, heightCm: number, side = false) {
  if (!Number.isFinite(heightCm) || heightCm < 100 || heightCm > 230)
    throw new Error("Enter a height between 100 and 230 cm.");
  if (c.landmarks.length < 33 || !c.mask)
    throw new Error(
      "The body contour was not captured. Please retry with even lighting.",
    );
  const reference = bodyReference(c, side);
  const offsets = c.heightOffsets ?? { crown: 0, heel: 0 };
  if (
    !Object.values(offsets).every(
      (v) => Number.isFinite(v) && Math.abs(v) <= 0.08,
    )
  )
    throw new Error(
      "Invalid height reference adjustment. Review head and floor lines.",
    );
  const crown =
    reference.crown === null ? null : reference.crown + offsets.crown;
  const heel = reference.heel === null ? null : reference.heel + offsets.heel;
  if (
    crown === null ||
    heel === null ||
    crown < 0.01 ||
    heel - crown < 0.45 ||
    heel >= 0.985
  )
    throw new Error(
      "Keep your head and feet fully visible, and stand closer to the guide.",
    );
  return { scale: heightCm / ((heel - crown) * c.height), crown, heel };
}

export function assessCapturePair(
  front: Capture,
  side: Capture,
  heightCm: number,
) {
  const f = calibrate(front, heightCm),
    s = calibrate(side, heightCm, true);
  // Compare normalized body heights, not cm/pixel: camera resolution alone
  // changes cm/pixel. Each view already has its own height-based calibration.
  const frontSpan = f.heel - f.crown,
    sideSpan = s.heel - s.crown;
  const relativeDifference =
    Math.abs(frontSpan - sideSpan) / Math.max(frontSpan, sideSpan);
  const reviewRequired = relativeDifference > 0.12;
  const severeMismatch = relativeDifference > 0.3;
  const message = !reviewRequired
    ? null
    : severeMismatch
      ? "The views have substantially different apparent heights. Your front-view measurements are preserved, but combined-view circumferences need manual measurement or a new scan with the camera fixed."
      : "Your apparent height differs between views. Each view was calibrated separately using your entered height. Pose, framing or camera movement can cause this difference. Review combined-view circumferences with a tape before use.";
  return {
    front: f,
    side: s,
    relativeDifference,
    reviewRequired,
    severeMismatch,
    message,
  };
}
