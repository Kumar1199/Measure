"use client";
import { useState } from "react";
import type { CaptureSet, CaptureLevels, View, Capture } from "@/lib/types";
import { defaultLevels, levelY, torsoAnchors } from "@/lib/captureQuality";
import { bodyReference } from "@/lib/bodyReference";
import {
  defaultPoints,
  pointLabels,
  viewLabels,
} from "@/lib/measurementCatalog";
import { validateReview, calibrate, calculateMeasurements } from "@/lib/measurementCalculations";
import { precisionAngles, precisionSpanVariation } from "@/lib/precisionScan";

const labels: Record<keyof CaptureLevels, string> = {
  neck: "Neckline",
  chest: "Chest",
  belly: "Belly",
  waist: "Trouser waistband",
  hip: "Fullest hip / seat",
};
const colors = {
  neck: "#efb9a8",
  chest: "#b1d0b5",
  belly: "#f1c38a",
  waist: "#8fdde2",
  hip: "#c8b9ef",
};
const views: View[] = ["front", "side", "back", "arm"];
export function CaptureReview({
  captures,
  heightCm,
  onChange,
  onComplete,
  onRetake,
}: {
  captures: CaptureSet;
  heightCm: number;
  onChange: (captures: CaptureSet) => void;
  onComplete: (captures: CaptureSet) => void;
  onRetake: (view: View) => void;
}) {
  const [confirmed, setConfirmed] = useState(false);
  const [backConfirmed, setBackConfirmed] = useState(false);
  const reviewed = {
    ...captures,
    ...Object.fromEntries(views.map((view) => [
      view,
      {
        ...captures[view],
        levels: captures[view].levels ?? { ...defaultLevels },
        points: captures[view].points ?? defaultPoints(captures[view], view),
        heightOffsets: captures[view].heightOffsets ?? { crown: 0, heel: 0 },
      },
    ])),
  } as CaptureSet;
  let error = "";
  let preview: ReturnType<typeof calculateMeasurements> = [];
  try {
    validateReview(reviewed);
    views.forEach((v) => calibrate(reviewed[v], heightCm, v === "side"));
    preview=calculateMeasurements(reviewed,{heightCm,unit:"cm",gender:"Unisex"});
  } catch (e) {
    error = e instanceof Error ? e.message : "Review capture geometry.";
  }
  const precisionVariation = precisionSpanVariation(captures.precision);
  const update = (view: View, values: Partial<Capture>) => {
    setConfirmed(false);
    onChange({ ...reviewed, [view]: { ...reviewed[view], ...values } });
  };
  return (
    <section className="capture-review">
      <div className="eyebrow">CHECK YOUR CAPTURE</div>
      <h1>Check the measurement lines.</h1>
      <p>
        Height reference: <strong>{heightCm.toFixed(1)} cm, barefoot.</strong>{" "}
        Align the dashed lines with the top of your head (excluding raised hair)
        and floor beneath your feet in every view. All four photos need the full
        body for scale.
      </p>
      <p>
        Match neckline, chest, belly, trouser waistband and fullest hip levels between
        front and side. Belly and waistband are independent. Keep fitted
        clothing, relaxed breathing and clear torso outlines.
      </p>
      <p>Shoulder dots are outline proposals, not confirmed anatomical tips. Check the outside shoulder tips and sleeve cuff endpoint carefully. Default positions alone do not verify placement.</p>
      {captures.precision && (
        <section className="precision-summary" aria-label="Precision scan coverage">
          <div>
            <span className="eyebrow">HEIGHT-CALIBRATED MULTI-ANGLE SCAN</span>
            <strong>{precisionAngles.filter((angle) => captures.precision?.captures[angle]).length}/8 rotation views accepted · {Object.values(captures.precision.details ?? {}).filter(Boolean).length}/4 detail views accepted</strong>
            <p>Entered height sets the centimetre scale. Dedicated torso, arm and thigh profiles provide the contours needed for the smaller circumferences; this is not a depth-sensor mesh.</p>
          </div>
          <div className="precision-ring" aria-hidden="true">
            {precisionAngles.map((angle, index) => <i key={angle} className={captures.precision?.captures[angle] ? "accepted" : ""} style={{ transform: `rotate(${index * 45}deg)` }} />)}
          </div>
          <small>{precisionVariation === null ? "Height consistency is unavailable." : `Height framing variation: ${(precisionVariation * 100).toFixed(1)}%. Keep this below 10% for the best result.`}</small>
        </section>
      )}
      <div className="capture-review-grid">
        {views.map((view) => {
          const capture = reviewed[view],
            levels = capture.levels!,
            points = capture.points!,
            offsets = capture.heightOffsets!;
          const reference = bodyReference(capture, view === "side");
          const torso = view === "front" || view === "side";
          const connections =
            view === "back"
              ? [["shoulderA", "shoulderB"]]
              : view === "arm"
                ? [
                    ["shoulder", "elbow"],
                    ["elbow", "wrist"],
                  ]
                : view === "front"
                  ? [["neck", "jacketHem"]]
                  : [];
          const t = torsoAnchors(capture, view === "side");
          return (
            <div className="profile-card" key={view}>
              <h2>{viewLabels[view]} view</h2>
              <button
                className="text-button"
                onClick={() => {
                  onChange(reviewed);
                  onRetake(view);
                }}
              >
                Retake {viewLabels[view].toLowerCase()} only
              </button>
              <div className="capture-review-image">
                {/* Local data URL, never uploaded. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={capture.image}
                  alt={viewLabels[view] + " capture for measurement review"}
                />
                <svg
                  viewBox="0 0 100 100"
                  preserveAspectRatio="none"
                  aria-hidden="true"
                >
                  {[reference.crown, reference.heel].map(
                    (y, i) =>
                      y !== null && (
                        <line
                          key={i}
                          x1="0"
                          x2="100"
                          y1={(y + offsets[i === 0 ? "crown" : "heel"]) * 100}
                          y2={(y + offsets[i === 0 ? "crown" : "heel"]) * 100}
                          stroke="white"
                          strokeWidth="0.3"
                          strokeDasharray="1 1"
                        />
                      ),
                  )}
                  {torso &&
                    (Object.keys(labels) as (keyof CaptureLevels)[]).map(
                      (key) => (
                        <line
                          key={key}
                          x1="0"
                          x2="100"
                          y1={levelY(capture, view === "side", key) * 100}
                          y2={levelY(capture, view === "side", key) * 100}
                          stroke={colors[key]}
                          strokeWidth="0.5"
                        />
                      ),
                    )}
                  {connections.map(([a, b]) => (
                    <line
                      key={a + b}
                      x1={points[a].x * 100}
                      y1={points[a].y * 100}
                      x2={points[b].x * 100}
                      y2={points[b].y * 100}
                      stroke="#ffcf8d"
                      strokeWidth="0.45"
                    />
                  ))}
                  {view === "side" && (
                    <line
                      x1={points.pantHem.x * 100}
                      x2={points.pantHem.x * 100}
                      y1={
                        (t.shoulder.y +
                          (t.hip.y - t.shoulder.y) * levels.waist) *
                        100
                      }
                      y2={points.pantHem.y * 100}
                      stroke="#ffcf8d"
                      strokeWidth="0.45"
                    />
                  )}
                  {Object.entries(points).map(([key, p], i) => (
                    <g key={key}>
                      <circle
                        cx={p.x * 100}
                        cy={p.y * 100}
                        r="0.9"
                        fill="#ffcf8d"
                      />
                      <text
                        x={p.x * 100 + 1}
                        y={p.y * 100}
                        fill="white"
                        fontSize="3"
                      >
                        {i + 1}
                      </text>
                    </g>
                  ))}
                </svg>
              </div>
              <details>
                <summary>Adjust height reference</summary>
                {(["crown", "heel"] as const).map((key) => (
                  <label className="review-slider" key={key}>
                    {key === "crown" ? "Top of head" : "Floor beneath feet"}
                    <input
                      type="range"
                      aria-label={viewLabels[view] + " " + key + " reference"}
                      min="-0.05"
                      max="0.05"
                      step="0.001"
                      value={offsets[key]}
                      onChange={(e) =>
                        update(view, {
                          heightOffsets: {
                            ...offsets,
                            [key]: Number(e.target.value),
                          },
                        })
                      }
                    />
                  </label>
                ))}
              </details>
              {torso &&
                (Object.keys(labels) as (keyof CaptureLevels)[]).map((key) => (
                  <label
                    className="review-slider"
                    key={key}
                    style={{ color: colors[key] }}
                  >
                    {labels[key]}
                    <input
                      type="range"
                      aria-label={
                        viewLabels[view] + " " + labels[key] + " level"
                      }
                      min={key === "neck" ? -0.35 : key === "chest" ? 0.05 : key === "hip" ? 0.8 : 0.4}
                      max={key === "neck" ? -0.02 : key === "chest" ? 0.55 : key === "hip" ? 1.4 : 1.2}
                      step="0.01"
                      value={levels[key] ?? defaultLevels.neck}
                      onChange={(e) =>
                        update(view, {
                          levels: { ...levels, [key]: Number(e.target.value) },
                        })
                      }
                    />
                  </label>
                ))}
              <details open>
                <summary>Review endpoints and desired hems</summary>
                {Object.entries(points).map(([key, p], i) => (
                  <fieldset className="endpoint-controls" key={key}>
                    <legend>
                      {i + 1}. {pointLabels[key]}
                    </legend>
                    {(["x", "y"] as const).map((axis) => (
                      <label key={axis}>
                        {axis === "x" ? "Horizontal" : "Vertical"}
                        <input
                          type="range"
                          min="0.01"
                          max="0.98"
                          step="0.001"
                          value={p[axis]}
                          aria-label={
                            viewLabels[view] +
                            " " +
                            pointLabels[key] +
                            " " +
                            axis
                          }
                          onChange={(e) =>
                            update(view, {
                              points: {
                                ...points,
                                [key]: { ...p, [axis]: Number(e.target.value) },
                              },
                            })
                          }
                        />
                      </label>
                    ))}
                  </fieldset>
                ))}
              </details>
            </div>
          );
        })}
      </div>
      {error && <p role="alert">{error}</p>}
      {!!preview.length && <div className="review-estimates"><h2>Live estimates in centimeters</h2><p>Check photo placement. Stability does not establish accuracy.</p><div className="review-estimate-grid">{preview.map(row=><div key={row.key}><strong>{row.name}</strong><span>{row.valueCm===null?"Needs clearer capture / tape":row.valueCm.toFixed(1)+" cm"}</span>{row.valueCm===null&&<small>{row.method}</small>}</div>)}</div></div>}
      <label className="review-confirm">
        <input
          type="checkbox"
          checked={backConfirmed}
          onChange={(e) => setBackConfirmed(e.target.checked)}
        />{" "}
        The Back photo shows my back with relaxed shoulders, and the Sleeve
        photo shows the intended slightly bent arm.
      </label>
      <label className="review-confirm">
        <input
          type="checkbox"
          checked={confirmed}
          onChange={(e) => setConfirmed(e.target.checked)}
        />{" "}
        I checked all height references, body levels, endpoints and desired
        hems.
      </label>
      <div className="review-actions">
        <button
          className="button primary"
          disabled={!confirmed || !backConfirmed || !!error}
          onClick={() => onComplete(reviewed)}
        >
          Calculate 12 measurements
        </button>
      </div>
      <p>
        All 12 measurements are attempted from the images. Small, obscured or merged neck/limb contours still need a clearer capture or tape entry. Confirm estimates with a tape before cutting.
      </p>
    </section>
  );
}
