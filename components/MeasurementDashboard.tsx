"use client";
import { useState } from "react";
import {
  ArrowUpRight,
  Check,
  Copy,
  FileDown,
  Info,
  Pencil,
  RotateCcw,
} from "lucide-react";
import { convert, confirmMeasurement } from "@/lib/measurementCalculations";
import type { Measurement, ScanResult, Unit } from "@/lib/types";
import { garmentsFor, tailoringCatalog, tailoringMeasurements } from "@/lib/tailoring";
import { BodyGuide } from "./BodyGuide";
export function MeasurementDashboard({
  result,
  onReset,
  onAdjust,
}: {
  result: ScanResult;
  onReset: () => void;
  onAdjust?: () => void;
}) {
  const [garment, setGarment] = useState("all"),
    [unit, setUnit] = useState<Unit>(result.profile.unit);
  const [tape, setTape] = useState<Record<string, number>>({}),
    [copied, setCopied] = useState(false),
    [notice, setNotice] = useState("");
  const [editing, setEditing] = useState<number | null>(null),
    [input, setInput] = useState("");
  // A tape value replaces its own estimate and refines every related one.
  const measurements = tailoringMeasurements(result.profile, result.readings, result.ratios, tape)
    .measurements.map((m, i) => tape[m.key] === undefined ? m : confirmMeasurement(result.measurements[i], tape[m.key]));
  const choices = garmentsFor(result.profile.gender);
  const chosen = choices.find((g) => g.key === garment);
  const shown = chosen ? measurements.filter((m) => chosen.fields.includes(m.key)) : measurements;
  const format = (m: Measurement) =>
    m.valueCm === null ? "—" : convert(m.valueCm, unit).toFixed(1);
  const exportData = () => ({
    schemaVersion: 3,
    ...result,
    measurements: shown,
    garment: chosen?.name ?? "All measurements",
    outputUnit: unit,
    disclaimer:
      "Camera estimates are not validated for cutting. Confirm critical dimensions with a tape. Null values require manual input.",
  });
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(
        JSON.stringify(exportData(), null, 2),
      );
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setNotice(
        "Clipboard access is unavailable. Use Download JSON to save your specification.",
      );
    }
  };
  const download = () => {
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(exportData(), null, 2)], {
        type: "application/json",
      }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = `form-${result.demo ? "sample" : "measurements"}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const save = (m: Measurement) => {
    const parsed = Number(input),
      value = unit === "in" ? parsed * 2.54 : parsed;
    if (
      !input.trim() ||
      !Number.isFinite(value) ||
      value < 0.1 ||
      value > 300
    ) {
      setNotice(
        "Enter a measurement between 0.1 and 300 cm.",
      );
      return;
    }
    setTape({ ...tape, [m.key]: value });
    setEditing(null);
    setNotice("Saved. Related estimates were updated to match your tape.");
  };
  const confirmed = Object.keys(tape).length;
  return (
    <section className="results">
      <div className="section-heading">
        <div>
          <div className="eyebrow accent">
            {result.demo
              ? "SAMPLE SPECIFICATION"
              : "YOUR PERSONAL SPECIFICATION"}
          </div>
          <h1>
            A better fit, by the numbers<span>.</span>
          </h1>
          <p>
            {result.demo
              ? "Explore a synthetic sample. These are not your body measurements."
              : "Everything was measured automatically. Pick a garment to see what your tailor needs."}
          </p>
        </div>
        <div className="result-actions no-print">
          {onAdjust && (
            <button className="button secondary" onClick={onAdjust}>
              Adjust lines
            </button>
          )}
          <button className="button secondary" onClick={onReset}>
            <RotateCcw size={15} /> New scan
          </button>
        </div>
      </div>
      <div className="result-overview">
        <div className="result-figure">
          <BodyGuide compact />
          <div>
            <span className="eyebrow">
              {result.demo
                ? "DEMO PROFILE"
                : `${result.profile.gender.toUpperCase()} FIT PROFILE`}
            </span>
            <strong>
              {convert(result.profile.heightCm, unit).toFixed(1)}{" "}
              <small>{unit}</small>
            </strong>
            <span>Entered height reference</span>
          </div>
        </div>
        <div className="result-stat">
          <span>MEASUREMENTS</span>
          <strong>{shown.length}</strong>
          <p>{chosen ? `For: ${chosen.name}` : "Every measurement"}</p>
        </div>
        <div className="result-stat">
          <span>CHECKED WITH A TAPE</span>
          <strong>{confirmed.toString().padStart(2, "0")}</strong>
          <p>Add one or two to sharpen the rest</p>
        </div>
      </div>
      <div className="result-note">
        <Info size={18} />
        <p>
          These are <strong>estimates</strong>. The ± shows where about 8 in 10
          people with your readings should fall. The body proportions come from
          a US Army survey, so unusual builds can fall outside. Check chest,
          waist and hip with a tape before cutting. No looseness is added.
        </p>
      </div>
      {result.calibration?.reviewRequired && (
        <div
          className="result-note calibration-note"
          role="status"
          style={{ marginTop: 12 }}
        >
          <Info size={18} />
          <p>
            <strong>
              Calibration review ·{" "}
              {Math.round(result.calibration.relativeDifference * 100)}%
              difference.
            </strong>{" "}
            {result.calibration.message}
          </p>
        </div>
      )}
      <div className="results-toolbar no-print">
        <label className="garment-picker">
          What are you stitching?
          <select value={garment} onChange={(e) => { setGarment(e.target.value); setEditing(null); }}>
            <option value="all">All measurements</option>
            {(["Men", "Women"] as const).map((group) => {
              const list = choices.filter((g) => g.for === group);
              return list.length > 0 && (
                <optgroup key={group} label={group}>
                  {list.map((g) => <option key={g.key} value={g.key}>{g.name}</option>)}
                </optgroup>
              );
            })}
          </select>
        </label>
        <div className="unit-switch" aria-label="Measurement output unit">
          <button
            aria-pressed={unit === "cm"}
            className={unit === "cm" ? "selected" : ""}
            onClick={() => {
              setUnit("cm");
              setEditing(null);
            }}
          >
            cm
          </button>
          <button
            aria-pressed={unit === "in"}
            className={unit === "in" ? "selected" : ""}
            onClick={() => {
              setUnit("in");
              setEditing(null);
            }}
          >
            in
          </button>
        </div>
      </div>
      <div className="measurement-table">
        <div className="table-heading">
          <span>MEASUREMENT</span>
          <span>VALUE</span>
          <span>METHOD / STATUS</span>
          <span className="no-print" />
        </div>
        {shown.map((m, i) => (
          <div
            key={m.id}
            className="measurement-row"
          >
            <div className="measurement-name">
              <span className="row-number">
                {String(i + 1).padStart(2, "0")}
              </span>
              <span>{m.name}</span>
            </div>
            <div className="measurement-value">
              {editing === m.id ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    save(m);
                  }}
                >
                  <input
                    autoFocus
                    aria-label={`Enter ${m.name}`}
                    type="number"
                    step="0.1"
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                  />
                  <button
                    className="icon-button"
                    type="submit"
                    aria-label="Save measurement"
                  >
                    <Check size={16} />
                  </button>
                </form>
              ) : (
                <>
                  {format(m)} <small>{unit}</small>
                  {m.status === "estimate" && m.rangeCm !== undefined && (
                    <small className="range">± {convert(m.rangeCm, unit).toFixed(1)}</small>
                  )}
                </>
              )}
            </div>
            <div className="measurement-method">
              <span className={`method-badge ${m.status} ${m.basis ?? ""}`}>
                {m.status === "reference"
                  ? "Your tape value"
                  : m.basis === "camera"
                    ? "Seen by camera"
                    : m.basis === "rule"
                      ? "Drafting rule"
                      : "From your proportions"}
              </span>
              <p>{m.method}</p>
              <details>
                <summary>How to measure {m.name.toLowerCase()}</summary>
                <p>
                  {tailoringCatalog.find((item) => item.key === m.key)?.guide}
                </p>
              </details>
              {m.tapeValueCm !== undefined && (
                <p className="comparison-note">
                  Original camera estimate:{" "}
                  {m.cameraEstimateCm == null
                    ? "Unavailable"
                    : convert(m.cameraEstimateCm, unit).toFixed(1) + " " + unit}
                  . Tape / entered: {convert(m.tapeValueCm, unit).toFixed(1)}{" "}
                  {unit}.
                  {m.differenceCm != null && (
                    <>
                      {" "}
                      Difference (camera − tape):{" "}
                      {convert(m.differenceCm, unit).toFixed(1)} {unit}.
                    </>
                  )}
                </p>
              )}
            </div>
            <button
              className="icon-button no-print"
              aria-label={`Edit ${m.name}`}
              onClick={() => {
                setEditing(editing === m.id ? null : m.id);
                setInput(m.valueCm === null ? "" : format(m));
              }}
            >
              <Pencil size={14} />
            </button>
          </div>
        ))}
      </div>
      <div className="export-bar no-print">
        <span>
          {result.demo ? "Sample sheet" : "Spec sheet"} ·{" "}
          {new Date(result.capturedAt).toLocaleDateString()}
        </span>
        <div>
          <button className="text-button" onClick={download}>
            Download JSON <ArrowUpRight size={14} />
          </button>
          <button className="button secondary" onClick={copy}>
            {copied ? <Check size={15} /> : <Copy size={15} />}{" "}
            {copied ? "Copied" : "Copy JSON"}
          </button>
          <button className="button primary" onClick={() => window.print()}>
            <FileDown size={16} /> Export PDF / Print
          </button>
        </div>
      </div>
      {notice && (
        <div role="status" className="notice">
          {notice}
          <button
            onClick={() => setNotice("")}
            aria-label="Dismiss notification"
          >
            ×
          </button>
        </div>
      )}
    </section>
  );
}
