"use client";
import { useState } from "react";
import type { Capture, CaptureSet, View } from "@/lib/types";
import { viewInstructions, viewLabels } from "@/lib/measurementCatalog";
import { CameraViewport } from "./CameraViewport";
import { PoseExample } from "./PoseExample";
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
  const [sequence, setSequence] = useState(0);
  const select = (next: View) => {
    setView(next);
    setSequence((n) => n + 1);
  };
  const captured = (capture: Capture, capturedView: View): View | null => {
    const updated = { ...captures, [capturedView]: capture };
    setCaptures(updated);
    onActive(true); // Lock the calibration profile while accepted views exist.
    const next = views.find((v) => !updated[v]);
    if (next) setView(next);
    else { setRunning(false); setView(null); }
    return next ?? null;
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
      <PoseExample view={view} />
      <p className="muted">Enable the camera once. All four views capture automatically, with an eight-second change-of-pose interval. Follow the picture and voice guidance; review the photos at the end.</p>
      <CameraViewport
        key={sequence}
        view={view}
        referenceFront={captures.front}
        disabled={disabled}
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
