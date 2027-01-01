import type { Frame, Landmark } from "./types";

export function visibleSideIndices(landmarks: Landmark[]) {
  const left = [11, 13, 15, 23, 25, 27, 29];
  const right = [12, 14, 16, 24, 26, 28, 30];
  const score = (indices: number[]) =>
    indices.reduce((sum, i) => sum + (landmarks[i]?.visibility ?? 0), 0);
  return score(left) >= score(right) ? left : right;
}

// Lowest outline row under the feet. Limited to just below the heel landmarks so
// that a floor shadow or rug in the mask cannot become the scale reference.
function outlineFloor(frame: Frame, heel: number, span: number) {
  const mask = frame.mask;
  if (!mask) return null;
  const feet = [29, 30, 31, 32].map((i) => frame.landmarks[i]?.x).filter(Number.isFinite);
  const lo = Math.max(0, Math.floor((Math.min(...feet) - 0.03) * mask.width));
  const hi = Math.min(mask.width - 1, Math.ceil((Math.max(...feet) + 0.03) * mask.width));
  const last = Math.min(mask.height - 1, Math.floor((heel + span * 0.12) * mask.height));
  for (let y = last; y > heel * mask.height; y--) {
    let count = 0;
    for (let x = lo; x <= hi; x++) if (mask.data[y * mask.width + x] >= 0.5) count++;
    if (count >= 3) return y === last && last < mask.height - 1 ? null : (y + 1) / mask.height;
  }
  return null;
}

// Use the same observable head and foot for framing and calibration. A hidden
// foot in a profile view is not a trustworthy calibration anchor.
export function bodyReference(frame: Frame, side = false) {
  const l = frame.landmarks;
  const near = visibleSideIndices(l);
  const headIndex =
    l[0]?.visibility >= 0.5
      ? 0
      : (l[7]?.visibility ?? 0) >= (l[8]?.visibility ?? 0)
        ? 7
        : 8;
  const head = l[headIndex];
  const heelIndices = side ? [near[6]] : [29, 30];
  const heels = heelIndices
    .map((i) => l[i])
    .filter((p) => p && p.visibility >= 0.45 && Number.isFinite(p.y));
  const heelPoint = heels.length ? Math.max(...heels.map((p) => p.y)) : null;
  let crown: number | null = null;
  const mask = frame.mask;
  if (head && mask && Number.isFinite(head.x) && Number.isFinite(head.y)) {
    const lo = Math.max(0, Math.floor((head.x - 0.06) * mask.width));
    const hi = Math.min(
      mask.width - 1,
      Math.ceil((head.x + 0.06) * mask.width),
    );
    const requiredPixels = Math.max(3, Math.round(mask.width * 0.01));
    let consecutive = 0;
    for (
      let y = Math.max(0, Math.floor((head.y - 0.18) * mask.height));
      y < Math.min(mask.height, head.y * mask.height);
      y++
    ) {
      let count = 0;
      for (let x = lo; x <= hi; x++)
        if (mask.data[y * mask.width + x] >= 0.65) count++;
      consecutive = count >= requiredPixels ? consecutive + 1 : 0;
      // A single noisy mask row above the head must not set the global scale.
      if (consecutive >= 3) {
        crown = (y - 2) / mask.height;
        break;
      }
    }
  }
  // Facing the camera, the model places heels well above the soles (about 7% of
  // body height in rendered tests), so the outline's lowest row is the floor.
  // In profile the near heel is already accurate, and from behind toes are hidden.
  const facing = !side && l[11]?.x > l[12]?.x;
  const heel =
    heelPoint !== null && facing && crown !== null
      ? (outlineFloor(frame, heelPoint, heelPoint - crown) ?? heelPoint)
      : heelPoint;
  return { head, headIndex, heel, crown, near };
}
