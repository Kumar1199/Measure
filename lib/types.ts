import type { Reading } from "./bodyModel";

/** Outline sizes relative to a main measurement at a nearby level. */
export type Ratios = { waist?: number; naturalWaist?: number; underbust?: number };
export type Unit = "cm" | "in";
export type Gender = "Men" | "Women" | "Unisex";
export type Profile = {
  heightCm: number;
  /** Optional. Makes every round measurement more accurate. */
  weightKg?: number;
  unit: Unit;
  gender: Gender;
};
export type Landmark = { x: number; y: number; z?: number; visibility: number };
export type Mask = { data: Float32Array; width: number; height: number };
export type Frame = {
  landmarks: Landmark[];
  worldLandmarks?: Landmark[];
  mask?: Mask;
  width: number;
  height: number;
  timestamp: number;
  brightness: number;
  people: number;
};
export type CaptureLevels = {
  neck?: number;
  chest: number;
  belly: number;
  waist: number;
  hip: number;
};
export type View = "front" | "side" | "back" | "arm";
export type PrecisionAngle =
  | "front"
  | "frontRight"
  | "right"
  | "backRight"
  | "back"
  | "backLeft"
  | "left"
  | "frontLeft";
export type PrecisionScan = {
  // These are whole-body views captured while the person turns in place. They
  // stay local and provide redundant silhouette diameters; they are not a
  // depth-sensor mesh.
  captures: Partial<Record<PrecisionAngle, Capture>>;
  details?: Partial<Record<"torso" | "arm" | "armProfile" | "thighProfile", Capture>>;
};
export type CaptureSet = Record<View, Capture> & { precision?: PrecisionScan };
export type Point = { x: number; y: number };
export type ReviewPoints = Record<string, Point>;
export type Capture = Frame & {
  image: string;
  // Recent valid observations, retained only in memory. No extra photos.
  samples?: Frame[];
  // Fractions of shoulder-to-hip distance, transferable across stable frames.
  levels?: CaptureLevels;
  heightOffsets?: { crown: number; heel: number };
  points?: ReviewPoints;
};
export type CaptureState =
  | "IDLE"
  | "CALIBRATING"
  | "A_POSE_FRONT"
  | "HOLDING_FRONT"
  | "TURN_INSTRUCTION"
  | "SIDE_PROFILE"
  | "HOLDING_SIDE"
  | "PROCESSING"
  | "RESULTS";
export type Check = { label: string; valid: boolean };
export type Validation = { valid: boolean; message: string; checks: Check[] };
export type Measurement = {
  id: number;
  key: string;
  name: string;
  category: "upper" | "lower" | "full";
  valueCm: number | null;
  status: "reference" | "estimate" | "manual" | "design";
  method: string;
  degrees?: boolean;
  /** About 8 in 10 people should fall within value ± this. */
  rangeCm?: number;
  basis?: "camera" | "body" | "rule";
  cameraEstimateCm?: number | null;
  tapeValueCm?: number;
  differenceCm?: number | null;
};
export type ScanResult = {
  measurements: Measurement[];
  profile: Profile;
  capturedAt: string;
  demo: boolean;
  /** What the estimates were built from, so a tape value can refine the rest. */
  readings: Reading[];
  ratios: Ratios;
  rejected: string[];
  calibration?: {
    relativeDifference: number;
    reviewRequired: boolean;
    severeMismatch: boolean;
    message: string | null;
    observations?: { front: number; side: number };
    reviewedLevels?: { front?: CaptureLevels; side?: CaptureLevels };
    heightOffsets?: {
      front?: Capture["heightOffsets"];
      side?: Capture["heightOffsets"];
    };
    views?: Partial<
      Record<
        View,
        {
          observations: number;
          levels?: CaptureLevels;
          points?: ReviewPoints;
          heightOffsets?: Capture["heightOffsets"];
          frameSize?: { width: number; height: number };
          calibrationSpan?: { crown: number; heel: number; cmPerPixel: number };
          projection?: { shoulder: number | null; upperArm: number | null; forearm: number | null };
        }
      >
    >;
    precision?: {
      expectedAngles: PrecisionAngle[];
      capturedAngles: PrecisionAngle[];
      heightSpanVariation: number | null;
      method: string;
    };
  };
};
