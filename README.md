# FORM — Personal fitting studio

Next.js App Router, TypeScript, Tailwind CSS and MediaPipe application with local pose inference, four-view guided capture, and exactly 12 tailoring measurements.

## Run

Use **Node.js 22.12 or newer**.

```sh
npm ci
npm run setup:vision
npm run dev
```

Open http://localhost:3000. Camera access requires localhost or HTTPS. Setup downloads Google's pose model and copies the installed MediaPipe WASM files into `public/vision`. Serve these assets with the application; there are no model CDN requests at runtime. `public/vision` is ignored in Git, so run setup in CI before building/deploying too.

```sh
npm run typecheck
npm test
npx playwright install chromium
npm run test:e2e
npm run build
npm start
```

This workspace also has a portable Node 22 executable at `.runtime/node.exe`, because the system Node is older. In PowerShell:

```powershell
$env:Path = 'D:\tailor\.runtime;' + $env:Path
.\.runtime\node.exe node_modules/next/dist/bin/next dev --hostname 0.0.0.0
```

## Deploy to Render

The root `render.yaml` defines a free Node web service in Singapore, tracking `main`. The build installs development dependencies, downloads the MediaPipe model/WASM assets, and builds Next.js. `npm start` binds to `0.0.0.0` and uses Render's `PORT` environment variable. No application secrets or database are needed. HTTPS on the deployed domain supports camera permissions.

Create a Render Blueprint from this repository to apply the configuration. Render assigns the public URL when the service is created. Free services can sleep when idle, so an initial visit may take longer. See [Render's Next.js guide](https://render.com/docs/deploy-nextjs-app).

## Capture workflow

1. Enter measured barefoot height. Height is calibration input, not a result field.
2. Capture Front, Side, Back and Sleeve views. Every view includes head and bare feet for independent height calibration. Keep the camera fixed and turn on the same floor mark. Each stage has its own pose instructions and a stable hold/countdown.
3. The Back stage requires relaxed arms and square shoulders. Its orientation is user-confirmed on review; the model does not independently establish front versus back. The Sleeve stage uses the arm on the left of the unmirrored photo, slightly bent and held in the image plane.
4. Review head/floor references, independent chest/belly/trouser-waist/hip lines, shoulder and sleeve endpoints, and chosen jacket/trouser hems. Retake any single view while preserving the others and their edits. Calibration profile is locked while accepted captures exist.
5. Confirm 12 results. Neckline, bicep, wrist and thigh use guided tape entry. Any other unclear or unstable estimate also requires tape entry.

## Exactly twelve fields

Neckline, Chest, Shoulder, Sleeve, Bicep, Wrist, Belly, Hip, Jacket Length, Pant Outseam, Thigh, Waist. There are no rise, inseam, height, calf or other legacy measurement rows. Screen, sample, JSON and print use the same catalog in lib/measurementCatalog.ts.

- Chest, belly, hip and trouser waist use matching user-reviewed front and side contour levels and an ellipse approximation. Belly and trouser waist are independent; no fixed waistband offset is assumed.
- Shoulder uses the reviewed back-view shoulder tips. It is a straight projected span, not a curved tape path across the back.
- Sleeve uses reviewed shoulder, elbow and cuff endpoints in the dedicated arm capture. The convention starts at the shoulder tip, not center back of neck.
- Jacket Length is a user-selected side-neck/high-shoulder to front hem vertical projection. Pant Outseam is the reviewed waistband to desired hem vertical projection. Neither includes surface curvature or automatically added garment ease.
- Neckline, bicep, wrist and thigh are deliberately not inferred from one diameter or low-resolution/occluded full-body contours. Each has a tape instruction in the dashboard.

## Measurement robustness and limits

This is an estimation workflow, not a validated measuring instrument. Software tests do not establish human measurement accuracy. Compare repeated scans against repeated tape measurements at matched anatomical levels across people, clothing and cameras before setting an accuracy target.

Each view retains up to seven valid observations. Bad poses, stalls, resolution changes and large apparent-height jumps reset the history. Each observation is calibrated separately, and reviewed endpoint corrections follow that observation's landmarks. Median measurements reduce isolated outliers; variable or insufficient observations produce manual fields. Three-row crown support and neighboring-row contour checks reduce mask noise. Side contours near arm landmarks are rejected heuristically; this cannot detect all occlusion or recover body shape under clothing.

Front/side apparent-height differences above 12% add a review notice; above 30%, combined-view circumferences are withheld. These are engineering safeguards, not validated accuracy thresholds. Invalid individual scale calibration must be corrected or retaken.

## Tape comparison and exports

Schema version 2 contains exactly 12 measurements with stable string keys, canonical centimeters, methodology, source status, profile and calibration review metadata for all four views. Editing a field retains its original camera estimate, the tape/user-entered value and the signed camera-minus-tape difference. Repeated edits preserve the original estimate. This is an individual comparison record, not a population accuracy claim. No default garment allowances are applied or exported.

## Privacy

Frames, masks, reviewed photos and profiles remain in memory. There are no accounts, uploads, analytics or browser persistence. Tracks stop after each capture, cancellation, hiding, errors or unmount. Exports contain measurement and calibration metadata, never images or masks. Accepted captures are discarded on completion, discard-all, reload or navigation away.

## Validation

Unit tests cover capture interruptions, slow inference, occlusion, framing, contour noise, independent levels, reviewed endpoints, burst variability, the 12-field contract and retained tape comparisons. Browser tests cover all four stages with mocked inference, single-view retakes, review on mobile, exact output counts, tape edits, exports, print, permissions and real model loading on a fake camera. Human pose and measurement accuracy still require physical testing.
