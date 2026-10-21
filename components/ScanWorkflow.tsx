"use client";
import { useState } from "react";
import type { Capture, CaptureSet, PrecisionAngle, View } from "@/lib/types";
import { viewInstructions, viewLabels } from "@/lib/measurementCatalog";
import { precisionStages } from "@/lib/precisionScan";
import { CameraViewport } from "./CameraViewport";
import { PoseExample } from "./PoseExample";
import { CaptureReview } from "./CaptureReview";

const quickViews: View[] = ["front", "side", "back", "arm"];
type DetailKey = "torso" | "arm" | "armProfile" | "thighProfile";
const isAngle = (key: string): key is PrecisionAngle => ["front", "frontRight", "right", "backRight", "back", "backLeft", "left", "frontLeft"].includes(key);
function precisionSet(angles: Partial<Record<PrecisionAngle, Capture>>, details: Partial<Record<DetailKey, Capture>>): CaptureSet | null {
  if (!angles.front || !angles.right || !angles.back || !details.arm) return null;
  return { front: angles.front, side: angles.right, back: angles.back, arm: details.arm, precision: { captures: angles, details } };
}

export function ScanWorkflow({ disabled, heightCm, onActive, onComplete }: {
  disabled: boolean; heightCm: number; onActive: (active: boolean) => void; onComplete: (captures: CaptureSet) => void;
}) {
  const [mode, setMode] = useState<"precision" | "quick">("precision");
  const [quickCaptures, setQuickCaptures] = useState<Partial<CaptureSet>>({});
  const [precisionCaptures, setPrecisionCaptures] = useState<Partial<Record<PrecisionAngle, Capture>>>({});
  const [details, setDetails] = useState<Partial<Record<DetailKey, Capture>>>({});
  const [view, setView] = useState<View | null>("front");
  const [stageIndex, setStageIndex] = useState(0);
  const [running, setRunning] = useState(false);
  const [sequence, setSequence] = useState(0);
  const currentStage = precisionStages[stageIndex];
  const resetMode = (next: "precision" | "quick") => {
    setMode(next); setQuickCaptures({}); setPrecisionCaptures({}); setDetails({});
    setStageIndex(0); setView("front"); setSequence((value) => value + 1); onActive(false);
  };
  const selectQuick = (next: View) => { setView(next); setSequence((value) => value + 1); };
  const selectPrecision = (next: View) => {
    const target = next === "front" ? "front" : next === "side" ? "right" : next === "back" ? "back" : "arm";
    const index = precisionStages.findIndex((stage) => stage.angle === target);
    setStageIndex(index); setView(precisionStages[index].qualityView); setSequence((value) => value + 1);
  };
  const captured = (capture: Capture, captureKey: string): View | null => {
    if (mode === "quick") {
      const capturedView = captureKey as View;
      const updated = { ...quickCaptures, [capturedView]: capture };
      setQuickCaptures(updated); onActive(true);
      const next = quickViews.find((item) => !updated[item]);
      if (next) setView(next); else { setRunning(false); setView(null); }
      return next ?? null;
    }
    const stage = precisionStages.find((item) => item.angle === captureKey)!;
    const nextAngles = isAngle(stage.angle) ? { ...precisionCaptures, [stage.angle]: capture } : precisionCaptures;
    const nextDetails = isAngle(stage.angle) ? details : { ...details, [stage.angle]: capture };
    if (isAngle(stage.angle)) setPrecisionCaptures(nextAngles); else setDetails(nextDetails);
    onActive(true);
    const allCaptured = precisionStages.every((item) => isAngle(item.angle) ? Boolean(nextAngles[item.angle]) : Boolean(nextDetails[item.angle]));
    const current = precisionStages.findIndex((item) => item.angle === captureKey);
    const next = allCaptured ? undefined : precisionStages.slice(current + 1).find((item) => isAngle(item.angle) ? !nextAngles[item.angle] : !nextDetails[item.angle]) ?? precisionStages.find((item) => isAngle(item.angle) ? !nextAngles[item.angle] : !nextDetails[item.angle]);
    if (next) { setStageIndex(precisionStages.indexOf(next)); setView(next.qualityView); }
    else { setRunning(false); setView(null); }
    return next?.qualityView ?? null;
  };
  const completed = mode === "quick"
    ? quickViews.every((item) => Boolean(quickCaptures[item]))
    : Boolean(precisionSet(precisionCaptures, details)) && precisionStages.every((item) => isAngle(item.angle) ? Boolean(precisionCaptures[item.angle]) : Boolean(details[item.angle]));
  const reviewCaptures = mode === "quick" ? quickCaptures as CaptureSet : precisionSet(precisionCaptures, details);
  if (!view && reviewCaptures) return <CaptureReview captures={reviewCaptures} heightCm={heightCm}
    onChange={(updated) => { if (mode === "quick") setQuickCaptures(updated); else { setPrecisionCaptures(updated.precision?.captures ?? precisionCaptures); setDetails({ ...(updated.precision?.details ?? details), arm: updated.arm }); } }}
    onComplete={onComplete} onRetake={mode === "quick" ? selectQuick : selectPrecision} />;
  const stage: { angle: string; label: string; instruction: string; qualityView: View } = mode === "precision" ? currentStage : { angle: view ?? "front", label: viewLabels[view ?? "front"], instruction: viewInstructions[view ?? "front"], qualityView: view ?? "front" };
  const captureCount = mode === "precision" ? precisionStages.filter((item) => isAngle(item.angle) ? precisionCaptures[item.angle] : details[item.angle]).length : quickViews.filter((item) => quickCaptures[item]).length;
  return <section>
    <div className="scan-mode" role="group" aria-label="Scan method">
      <button className={mode === "precision" ? "selected" : ""} disabled={running} onClick={() => resetMode("precision")}>Precision 3D scan <small>8 angles + 4 detail views</small></button>
      <button className={mode === "quick" ? "selected" : ""} disabled={running} onClick={() => resetMode("quick")}>Quick scan <small>4 views</small></button>
    </div>
    <div className="scan-stages" aria-label="Capture stages">
      {(mode === "precision" ? precisionStages : quickViews.map((item) => ({ angle: item, label: viewLabels[item], qualityView: item, instruction: viewInstructions[item] }))).map((item, index) =>
        <button key={item.angle} className={(mode === "precision" ? index === stageIndex : item.qualityView === view) ? "selected" : ""} disabled={running} onClick={() => mode === "precision" ? (setStageIndex(index), setView(item.qualityView), setSequence((value) => value + 1)) : selectQuick(item.qualityView)}>
          {mode === "precision" ? (isAngle(item.angle) ? precisionCaptures[item.angle] && "✓ " : details[item.angle as DetailKey] && "✓ ") : quickCaptures[item.qualityView] && "✓ "}{item.label}
        </button>)}
    </div>
    <div className="result-note"><p><strong>{stage.label}.</strong> {stage.instruction}</p></div>
    <PoseExample view={stage.qualityView} />
    <p className="muted">{mode === "precision" ? `Height-calibrated silhouette scan · ${captureCount}/12 positions accepted. Keep the phone fixed and turn on the same floor mark.` : "Enable the camera once. All four views capture automatically, with an eight-second change-of-pose interval."}</p>
    <CameraViewport key={sequence} view={stage.qualityView} captureKey={stage.angle} displayLabel={stage.label} instruction={stage.instruction}
      referenceFront={mode === "precision" ? precisionCaptures.front : quickCaptures.front} disabled={disabled} onCapture={captured} onState={() => {}}
      onActive={(value) => { setRunning(value); onActive(value || captureCount > 0); }} />
    <p className="muted">No marker is required: entered height sets scale. Extra angles detect inconsistent framing and add silhouette evidence, but remain camera estimates.</p>
    {completed && !running && <button className="button secondary" onClick={() => setView(null)}>Review captures</button>}
  </section>;
}
