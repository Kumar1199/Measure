import type { Measurement, Capture, View, ReviewPoints } from "./types";
import { shoulderTip } from "./silhouette";

export const measurementCatalog: {
  key: string;
  name: string;
  category: Measurement["category"];
  guide: string;
}[] = [
  {
    key: "neck",
    name: "Neckline",
    category: "upper",
    guide:
      "Measure around the neck where the collar sits. Keep the tape snug without compressing skin. Enter the body circumference; collar ease is separate.",
  },
  {
    key: "chest",
    name: "Chest",
    category: "upper",
    guide:
      "Measure horizontally around the fullest chest, under the armpits, breathing normally. Match the reviewed chest line.",
  },
  {
    key: "shoulder",
    name: "Shoulder",
    category: "upper",
    guide:
      "Measure shoulder tip to shoulder tip across the back. The camera gives a straight projected span; confirm the curved tape path.",
  },
  {
    key: "sleeve",
    name: "Sleeve",
    category: "upper",
    guide:
      "Use the reviewed arm: shoulder tip through the slightly bent elbow to the cuff endpoint at the wrist. Do not start at the center back of the neck.",
  },
  {
    key: "bicep",
    name: "Bicep",
    category: "upper",
    guide:
      "Measure around the fullest upper arm with the muscle relaxed. Do not flex or measure over a loose sleeve.",
  },
  {
    key: "wrist",
    name: "Wrist",
    category: "upper",
    guide:
      "Remove your watch. Measure around the wrist at the cuff location, without adding cuff ease.",
  },
  {
    key: "belly",
    name: "Belly",
    category: "upper",
    guide:
      "Measure around the abdomen at the reviewed belly line, breathing normally. This is independent of the trouser waistband.",
  },
  {
    key: "hip",
    name: "Hip",
    category: "lower",
    guide:
      "Measure horizontally around the fullest seat. Match the hip line in both views; do not include pockets or bulky clothing.",
  },
  {
    key: "jacketLength",
    name: "Jacket Length",
    category: "full",
    guide:
      "Choose the desired front hem. Measure from the side-neck/high-shoulder point down to that hem. The camera gives a projected length, not the curved tape path over the chest.",
  },
  {
    key: "pantOutseam",
    name: "Pant Outseam",
    category: "full",
    guide:
      "Measure from the chosen trouser waistband down the outside leg to the intended hem. Keep this distinct from waist-to-floor.",
  },
  {
    key: "thigh",
    name: "Thigh",
    category: "lower",
    guide:
      "Measure around the fullest upper thigh just below the crotch, relaxed. Camera estimates require separate front and side outlines of the same thigh. Use a tape if the legs overlap.",
  },
  {
    key: "waist",
    name: "Waist",
    category: "lower",
    guide:
      "Measure around the exact level where the trousers will sit. Match the independent waistband line; do not substitute belly or natural waist.",
  },
];

// Camera readings that feed the body model but are not shown as they are.
export const supportingReadings: typeof measurementCatalog = [
  ["underbust", "Under bust"], ["naturalWaist", "Natural waist"], ["calf", "Calf"],
  ["jointWidth", "Shoulder joints"], ["jointArm", "Arm joints"],
].map(([key, name]) => ({ key, name, category: "upper", guide: "" }));

export const viewLabels: Record<View, string> = {
  front: "Front",
  side: "Side",
  back: "Back",
  arm: "Sleeve",
};
export const viewInstructions: Record<View, string> = {
  front:
    "Face the camera. Keep your whole body visible, feet slightly apart and arms 30–45° from your sides. Breathe normally.",
  side: "Turn 90° on the same floor mark. Keep the camera fixed and your whole body visible. Keep your arms from extending the chest, belly and waistband outline; review overlap after capture.",
  back: "Face away from the camera with shoulders relaxed and arms down. Keep head and bare feet in frame. The detector cannot verify that this is your back; confirm it on the review photo.",
  arm: "Face the camera with both arms visible. Slightly bend the arm on the RIGHT of the mirrored live preview (LEFT in the review photo), about 10–40° from straight. Keep it away from your torso, with shoulder, elbow and wrist in the image plane. Keep head and feet visible for scale.",
};

export function defaultPoints(c: Capture, view: View): ReviewPoints {
  const l = c.landmarks;
  const point = (i: number) => ({ x: l[i].x, y: l[i].y });
  if (view === "back") return { shoulderA: shoulderTip(c,11), shoulderB: shoulderTip(c,12) };
  if (view === "arm") {
    const [s, e, w] = l[11].x < l[12].x ? [11, 13, 15] : [12, 14, 16];
    return { shoulder: shoulderTip(c,s), elbow: point(e), wrist: point(w) };
  }
  if (view === "front")
    return {
      neck: {
        x: (l[11].x + l[12].x) / 2 - Math.abs(l[11].x - l[12].x) * 0.15,
        y: (l[11].y + l[12].y) / 2 - 0.025,
      },
      jacketHem: {
        x: (l[23].x + l[24].x) / 2,
        y: (l[23].y + l[24].y) / 2 + 0.12,
      },
    };
  const i = l[27].visibility >= l[28].visibility ? 27 : 28;
  return { pantHem: point(i) };
}

export const pointLabels: Record<string, string> = {
  shoulderA: "First shoulder tip",
  shoulderB: "Second shoulder tip",
  shoulder: "Sleeve shoulder tip",
  elbow: "Elbow",
  wrist: "Cuff endpoint",
  neck: "Side-neck / high shoulder",
  jacketHem: "Desired jacket hem",
  pantHem: "Desired trouser hem",
};
