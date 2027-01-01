import type {
  Capture,
  CaptureSet,
  View,
  Point,
  Measurement,
  Profile,
  ScanResult,
} from "./types";
import { defaultPoints, measurementCatalog, supportingReadings } from "./measurementCatalog";
import { bodyReference, visibleSideIndices } from "./bodyReference";
import { autoLevels, defaultLevels, median, torsoAnchors } from "./captureQuality";
import { limbSlice, limbIsIsolated } from "./silhouette";
import { projectionRatio, projectionDiagnostics, sleeveIndices, armLengthRatioToFront } from "./projectionQuality";
import { measureBody } from "./tailoring";
import { precisionAngles, precisionDetail, precisionProfiles, precisionSpanVariation } from "./precisionScan";

const coreViews: View[] = ["front", "side", "back", "arm"];

function reviewedPoint(c: Capture, key: string, view: View): Point {
  return c.points?.[key] ?? defaultPoints(c, view)[key];
}

function singleMeasurements(
  captures: CaptureSet,
  profile: Profile,
): Measurement[] {
  const { front, side, back, arm } = captures;
  const pair = assessCapturePair(front, side, profile.heightCm);
  const profileViews = [side, ...precisionProfiles(captures.precision)];
  const torsoDetail = precisionDetail(captures.precision, "torso");
  const armProfile = precisionDetail(captures.precision, "armProfile") ?? side;
  const thighProfile = precisionDetail(captures.precision, "thighProfile") ?? side;
  const scale = (c: Capture, isSide = false) =>
    calibrate(c, profile.heightCm, isSide).scale;
  const length = (c: Capture, a: Point, b: Point, isSide = false) =>
    Math.hypot((a.x - b.x) * c.width, (a.y - b.y) * c.height) *
    scale(c, isSide);
  const circumference = (key: "neck" | "chest" | "underbust" | "naturalWaist" | "belly" | "waist" | "hip") => {
    const level = (c: Capture, isSide: boolean) => {
      const l = c.levels ?? autoLevels(c, isSide);
      // Two extra levels, placed between the reviewed chest and belly lines.
      if (key === "underbust") return l.chest + (l.belly - l.chest) * 0.28;
      if (key === "naturalWaist") return l.chest + (l.belly - l.chest) * 0.67;
      return l[key] ?? defaultLevels.neck!;
    };
    if (pair.severeMismatch) return null;
    const frontWidth = (() => {
      const c = key === "neck" || key === "chest" ? (torsoDetail ? { ...torsoDetail, levels: front.levels } : front) : front;
      const { shoulder, hip } = torsoAnchors(c, false);
      const t = level(c, false);
      const y = shoulder.y + (hip.y - shoulder.y) * t;
      const x = shoulder.x + (hip.x - shoulder.x) * t;
      const slice = robustContourSlice(c, y, x);
      if (!slice || (slice.right-slice.left)*c.mask!.width<8 || (key!=="neck" && armObscuresSlice(c,y,slice,false))) return null;
      return (slice.right - slice.left) * c.width * scale(c, false);
    })();
    const depths = profileViews.map((c) => {
      const { shoulder, hip } = torsoAnchors(c, true);
      const t = level(c, true);
      const y = shoulder.y + (hip.y - shoulder.y) * t;
      const x = shoulder.x + (hip.x - shoulder.x) * t;
      const slice = robustContourSlice(c, y, x);
      if (!slice || (slice.right-slice.left)*c.mask!.width<8 || (key!=="neck" && armObscuresSlice(c,y,slice,true))) return null;
      return (slice.right - slice.left) * c.width * scale(c, true);
    }).filter((value): value is number => value !== null);
    return frontWidth && depths.length
      ? ellipsePerimeter(frontWidth, median(depths))
      : null;
  };
  const near=visibleSideIndices(side.landmarks);
  const pairedLimb=(a:number,b:number,t:number)=>{
    if(pair.reviewRequired)return null;
    const slices=[front,side].map((c,i)=>{
      const ratio=projectionRatio(c,a,b);
      if(ratio!==null&&ratio<0.92)return null;
      const slice=limbSlice(c,a,b,t,i===1);
      return slice&&limbIsIsolated(c,a,b,t,slice.widthPixels)?slice.widthPixels*scale(c,i===1):null;
    });
    return slices[0]&&slices[1]?ellipsePerimeter(slices[0],slices[1]):null;
  };
  const armDetailLimb = (upper: boolean) => {
    if (pair.reviewRequired) return null;
    const [s, e, w] = sleeveIndices(arm);
    const armSlice = limbSlice(arm, upper ? s : e, upper ? e : w, upper ? 0.5 : 0.94, false);
    const profileNear = visibleSideIndices(armProfile.landmarks);
    const profileSlice = limbSlice(armProfile, profileNear[upper ? 0 : 1], profileNear[upper ? 1 : 2], upper ? 0.5 : 0.94, true);
    if (!armSlice || !profileSlice || !limbIsIsolated(arm, upper ? s : e, upper ? e : w, upper ? 0.5 : 0.94, armSlice.widthPixels) || !limbIsIsolated(armProfile, profileNear[upper ? 0 : 1], profileNear[upper ? 1 : 2], upper ? 0.5 : 0.94, profileSlice.widthPixels)) return null;
    return ellipsePerimeter(armSlice.widthPixels * scale(arm), profileSlice.widthPixels * scale(armProfile, true));
  };
  const backA = reviewedPoint(back, "shoulderA", "back"),
    backB = reviewedPoint(back, "shoulderB", "back");
  const a = reviewedPoint(arm, "shoulder", "arm"),
    e = reviewedPoint(arm, "elbow", "arm"),
    w = reviewedPoint(arm, "wrist", "arm");
  const [as,ae,aw]=sleeveIndices(arm);
  const sleeveProjection=[projectionRatio(arm,as,ae),projectionRatio(arm,ae,aw)].every(r=>r===null||r>=0.92);
  const compared=armLengthRatioToFront(front,arm);
  const shoulderProjection=projectionRatio(back,11,12);
  const sideTorso = torsoAnchors(side, true);
  const waistband = (side.levels ?? autoLevels(side, true)).waist;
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
    neck: circumference("neck"),
    chest: circumference("chest"),
    shoulder: shoulderProjection===null||shoulderProjection>=0.95?length(back, backA, backB):null,
    sleeve: sleeveProjection&&(compared===null||compared>=0.85)?length(arm, a, e) + length(arm, e, w):null,
    bicep: armDetailLimb(true) ?? pairedLimb(near[0],near[1],0.5),
    wrist: armDetailLimb(false) ?? pairedLimb(near[1],near[2],0.94),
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
    thigh: (() => {
      const thighNear = visibleSideIndices(thighProfile.landmarks);
      const frontSlice = limbSlice(front, near[3], near[4], 0.32, false);
      const profileSlice = limbSlice(thighProfile, thighNear[3], thighNear[4], 0.32, true);
      return frontSlice && profileSlice && limbIsIsolated(front, near[3], near[4], 0.32, frontSlice.widthPixels) && limbIsIsolated(thighProfile, thighNear[3], thighNear[4], 0.32, profileSlice.widthPixels)
        ? ellipsePerimeter(frontSlice.widthPixels * scale(front), profileSlice.widthPixels * scale(thighProfile, true))
        : pairedLimb(near[3],near[4],0.32);
    })(),
    waist: circumference("waist"),
    underbust: circumference("underbust"),
    naturalWaist: circumference("naturalWaist"),
    calf: pairedLimb(near[4], near[5], 0.3),
    jointWidth: length(front, front.landmarks[11], front.landmarks[12]),
    jointArm: (() => {
      const lengths = ([[front, 11, 13, 15], [front, 12, 14, 16], [arm, as, ae, aw]] as const)
        .filter(([c, a, b, d]) =>
          [a, b, d].every((i) => c.landmarks[i].visibility >= 0.6) &&
          [projectionRatio(c, a, b), projectionRatio(c, b, d)].every((r) => r === null || r >= 0.92))
        .map(([c, a, b, d]) => length(c, c.landmarks[a], c.landmarks[b]) + length(c, c.landmarks[b], c.landmarks[d]));
      return lengths.length ? median(lengths) : null;
    })(),
  };
  const methods: Record<string, string> = {
    neck: "Matched front/side neckline contours; ellipse estimate. Remove collars and hair from the neckline. If unresolved, retake with a clearer outline or enter a tape value.",
    bicep:
      "Arm-detail and profile upper-arm contours; ellipse estimate. The precision scan uses a separated arm first, then falls back to matching full-body views. Unresolved or torso-merged contours need a retake or tape value.",
    wrist:
      "Arm-detail and profile wrist contours; ellipse estimate. At least eight mask pixels across each diameter are required. Remove cuffs, watches and bracelets; unresolved contours need a retake or tape value.",
    thigh:
      "Paired front/side upper-thigh contours; ellipse estimate. Both legs must be visibly separated. Occluded or merged legs need a retake or tape value.",
    shoulder:
      "Local shoulder-outline proposals reviewed on the back photo; straight projected span, not a surface tape path. Retake if the back is rotated or confirm the anatomical tips manually.",
    sleeve:
      "Reviewed shoulder–elbow–cuff path. Model-depth and front-view length checks reject a foreshortened arm; retake with the arm sideways if rejected. Depth is a quality signal, not a tape scale.",
    jacketLength:
      "User-selected jacket hem from side-neck/high-shoulder point. Vertical projection; verify over-chest tape length.",
    pantOutseam:
      "Reviewed trouser waistband to selected hem. Vertical projection, not curved side-seam length.",
  };
  return [...measurementCatalog, ...supportingReadings].map((item, index) => {
    const value = values[item.key];
    const valid = value !== null && Number.isFinite(value) && value > 0;
    return {
      id: index + 1,
      key: item.key,
      name: item.name,
      category: item.category,
      valueCm: valid ? value : null,
      status: valid ? "estimate" : "manual",
      method: (!valid?"Unresolved: retake the relevant view or enter a tape value. ":"") + (methods[item.key] ??
        "Reviewed matching front and side levels; robust contours with an ellipse approximation. " +
          (!valid
            ? "Unclear contour, arm overlap or mismatched views: enter a tape measurement. "
            : "") +
          (pair.reviewRequired
            ? "View calibration differs; confirm with a tape."
            : "Confirm with a tape before cutting.")),
    };
  });
}

export function validateReview(captures: CaptureSet) {
  for (const view of ["front", "side", "back", "arm"] as const) {
    const c = captures[view];
    if (!c) throw new Error(`Capture the ${view} view before calculating.`);
    const levels = c.levels ?? autoLevels(c, view === "side");
    if (
      !Object.entries(levels).every(
        ([key,v]) => Number.isFinite(v) && v >= (key==="neck"?-0.35:0.05) && v <= (key==="neck"?-0.02:1.4),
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
    t.shoulder.y + (t.hip.y - t.shoulder.y) * (s.levels ?? autoLevels(s, true)).waist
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
  const count = Math.min(...coreViews.map((view) => captures[view].samples?.length ?? 0));
  if (count < 3) return base;
  const observations = Array.from({ length: count }, (_, i) => {
    try {
      return singleMeasurements(
        Object.fromEntries(coreViews.map((view) => [view, observation(captures[view], i, view)])) as unknown as CaptureSet,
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
    ...measureBody(captures, profile, calculateMeasurements(captures, profile)),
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
        coreViews.map((view) => {
          const c = captures[view];
          return [
          view,
          {
            observations: c.samples?.length ?? 1,
            levels: c.levels,
            points: c.points,
            heightOffsets: c.heightOffsets,
            frameSize: {width:c.width,height:c.height},
            calibrationSpan: (()=>{const k=calibrate(c,profile.heightCm,view==="side");return {crown:k.crown,heel:k.heel,cmPerPixel:k.scale};})(),
            projection: projectionDiagnostics(c),
          },
        ];
        }),
      ),
      precision: captures.precision ? {
        expectedAngles: precisionAngles,
        capturedAngles: precisionAngles.filter((angle) => Boolean(captures.precision?.captures[angle])),
        heightSpanVariation: precisionSpanVariation(captures.precision),
        method: "Height-calibrated multi-angle silhouette scan. The entered height sets scale; repeated left/right profiles provide redundant depth evidence. This is not a depth-sensor mesh or a tape replacement.",
      } : undefined,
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
  // Place each edge where confidence crosses one half, between two pixels. Whole
  // pixels always came out one pixel narrow, close to 1 cm at full-body distance.
  const at = (x: number) => mask.data[row * mask.width + x];
  const edge = (x: number, step: 1 | -1) => {
    while (x + step > 0 && x + step < mask.width - 1 && at(x + step) >= 0.5) x += step;
    const inside = at(x), outside = at(x + step);
    const part = inside > outside ? Math.min(1, Math.max(0, (inside - 0.5) / (inside - outside))) : 0.5;
    return x + 0.5 + step * part;
  };
  const left = threshold <= 0.65 ? edge(run.left, -1) : run.left;
  const right = threshold <= 0.65 ? edge(run.right, 1) : run.right + 1;
  return { left: left / mask.width, right: right / mask.width };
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
  side = true,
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
    if(!side) {
      // A front torso run containing an arm center is already merged, even
      // when that center is not close to the outer edge of the merged run.
      return x>slice.left && x<slice.right;
    }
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
