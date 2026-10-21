import type { Capture, PrecisionAngle, PrecisionScan, View } from "./types";
import { bodyReference } from "./bodyReference";

export type PrecisionStage = {
  angle: PrecisionAngle | "arm";
  label: string;
  instruction: string;
  // Reuse the established pose checks. Diagonal positions use the front
  // A-pose checks because a 45 degree turn is neither a true profile nor back.
  qualityView: View;
};

export const precisionStages: PrecisionStage[] = [
  { angle: "front", label: "Front · 0°", qualityView: "front", instruction: "Face the camera. Keep arms 30–45° away from your body and feet slightly apart." },
  { angle: "frontRight", label: "Front right · 45°", qualityView: "front", instruction: "Turn right 45°. Keep the same A-pose, floor mark and camera distance." },
  { angle: "right", label: "Right · 90°", qualityView: "side", instruction: "Turn right 90°. Keep the near arm slightly forward so the torso outline stays clear." },
  { angle: "backRight", label: "Back right · 135°", qualityView: "front", instruction: "Turn right 135°. Keep arms slightly away from your sides and remain on the floor mark." },
  { angle: "back", label: "Back · 180°", qualityView: "back", instruction: "Face away from the camera. Square your shoulders and relax your arms beside your body." },
  { angle: "backLeft", label: "Back left · 225°", qualityView: "front", instruction: "Turn left 45° from the back. Keep arms slightly away from your sides." },
  { angle: "left", label: "Left · 270°", qualityView: "side", instruction: "Show your left profile. Keep the near arm forward and the full body in frame." },
  { angle: "frontLeft", label: "Front left · 315°", qualityView: "front", instruction: "Turn left 45° from the front. Keep the same A-pose and stay still." },
  { angle: "arm", label: "Arm detail", qualityView: "arm", instruction: "Face the camera. Hold one arm clear of your torso, sideways in the camera plane, with a slight elbow bend." },
];

export const precisionAngles = precisionStages
  .filter((stage): stage is PrecisionStage & { angle: PrecisionAngle } => stage.angle !== "arm")
  .map((stage) => stage.angle);

export function precisionSpanVariation(scan: PrecisionScan | undefined) {
  const spans = Object.values(scan?.captures ?? {})
    .map((capture) => {
      if (!capture) return null;
      const reference = bodyReference(capture, true);
      return reference.crown === null || reference.heel === null
        ? null
        : reference.heel - reference.crown;
    })
    .filter((span): span is number => span !== null && span > 0);
  if (spans.length < 2) return null;
  const average = spans.reduce((sum, span) => sum + span, 0) / spans.length;
  return Math.max(...spans.map((span) => Math.abs(span - average))) / average;
}

export function precisionProfiles(scan: PrecisionScan | undefined): Capture[] {
  const captures = scan?.captures;
  return [captures?.right, captures?.left].filter(
    (capture): capture is Capture => Boolean(capture),
  );
}
