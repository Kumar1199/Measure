"use client";
import { useState } from "react";
import type { Capture, CaptureSet, View } from "@/lib/types";
import { viewInstructions, viewLabels } from "@/lib/measurementCatalog";
import { CameraViewport } from "./CameraViewport";
import { CaptureReview } from "./CaptureReview";

const views: View[] = ["front", "side", "back", "arm"];
export function ScanWorkflow({
  disabled,
  heightCm,
  onActive,
  onComplete,
}: {
  disabled: boolean;
  heightCm: number;
  onActive: (active: boolean) => void;
  onComplete: (captures: CaptureSet) => void;
}) {
  const [captures, setCaptures] = useState<Partial<CaptureSet>>({});
  const [view, setView] = useState<View | null>("front");
  const [running, setRunning] = useState(false);
  const [acknowledged, setAcknowledged] = useState(false);
  const [sequence, setSequence] = useState(0);
  const select = (next: View) => {
    setView(next);
    setAcknowledged(false);
    setSequence((n) => n + 1);
  };
  const captured = (capture: Capture) => {
    if (!view) return;
    const updated = { ...captures, [view]: capture };
    setCaptures(updated);
    setRunning(false);
    onActive(true); // Lock the calibration profile while accepted views exist.
    const next = views.find((v) => !updated[v]);
    if (next) select(next);
    else setView(null);
  };
  if (!view)
    return (
      <CaptureReview
        captures={captures as CaptureSet}
        heightCm={heightCm}
        onChange={setCaptures}
        onComplete={onComplete}
        onRetake={select}
      />
    );
  return (
    <section>
      <div className="scan-stages" aria-label="Capture stages">
        {views.map((v) => (
          <button
            key={v}
            className={view === v ? "selected" : ""}
            disabled={running}
            onClick={() => select(v)}
          >
            {captures[v] ? "✓ " : ""}
            {viewLabels[v]}
          </button>
        ))}
      </div>
      <div className="result-note">
        <p>
          <strong>{viewLabels[view]} view.</strong> {viewInstructions[view]}
        </p>
      </div>
      {(view === "back" || view === "arm") && (
        <label className="review-confirm">
          <input
            type="checkbox"
            checked={acknowledged}
            onChange={(e) => setAcknowledged(e.target.checked)}
            disabled={running}
          />
          {view === "back"
            ? "I am ready to turn my back to the camera after enabling it."
            : "I understand the sleeve pose and will review the correct arm."}
        </label>
      )}
      <CameraViewport
        key={`${view}-${sequence}`}
        view={view}
        disabled={
          disabled || ((view === "back" || view === "arm") && !acknowledged)
        }
        onCapture={captured}
        onState={() => {}}
        onActive={(value) => {
          setRunning(value);
          onActive(value || Object.keys(captures).length > 0);
        }}
      />
      <p className="muted">
        Keep the camera and floor mark fixed for all four full-body captures.
        Accepted views stay in this session when you retake one view.
      </p>
      {views.every((v) => captures[v]) && !running && (
        <button className="button secondary" onClick={() => setView(null)}>
          Return to review
        </button>
      )}
    </section>
  );
}
