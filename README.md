# FORM — Personal fitting studio

Next.js App Router, TypeScript, Tailwind CSS and MediaPipe application with local pose inference, guided camera capture, and the body measurements a tailor needs for common men's and women's garments.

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

## Deploy to Vercel

Live at https://manikanta-form.vercel.app. Pushing to `main` deploys it. `vercel.json` downloads the pose model before building; no secrets or database are needed.

## Deploy to Render

The root `render.yaml` defines a free Node web service in Singapore, tracking `main`. The build installs development dependencies, downloads the MediaPipe model/WASM assets, and builds Next.js. `npm start` binds to `0.0.0.0` and uses Render's `PORT` environment variable. No application secrets or database are needed. HTTPS on the deployed domain supports camera permissions.

Create a Render Blueprint from this repository to apply the configuration. Render assigns the public URL when the service is created. Free services can sleep when idle, so an initial visit may take longer. See [Render's Next.js guide](https://render.com/docs/deploy-nextjs-app).

## Capture workflow

1. Enter barefoot height (required) and weight (optional, but it narrows the round measurements). Choose Men, Women or Unisex.
2. Enable the camera once. **Quick scan** (default) takes four positions: front, side, back and sleeve. **Detailed scan** takes twelve. Positions advance automatically. Keep the camera fixed and turn on the same spot, with head and bare feet in view.
3. Results appear as soon as the last photo is taken. Nothing has to be dragged or confirmed.
4. Optional: *Adjust lines* opens the photos so the measurement lines can be moved and the results recalculated.
5. Pick what is being stitched to see only the measurements that garment needs.

## Measurements and garments

There are 36 measurements (33 for men, without the bust-specific ones). They and the garments are defined in `lib/tailoring.ts`.

- **Men:** shirt, trousers, suit, waistcoat, kurta, sherwani, pyjama.
- **Women:** blouse, kurti, salwar, lehenga, gown, shirt/top, trousers, blazer.

All values are body measurements; no stitching ease is added.

## How a value is calculated

1. **Camera readings.** Height sets the scale of each photo. The floor is the bottom of the body outline when facing the camera, and the heel landmark otherwise. Outline widths at the chest, waist, belly, hip and limbs come from sub-pixel mask edges, and front and side widths are combined as an ellipse. Each view keeps up to seven observations and uses the median.
2. **Body model.** `lib/bodyModel.ts` combines those readings with height and weight, using how body measurements vary together in the ANSUR II survey. Less certain readings count for less. A camera reading that strongly disagrees with the rest is dropped, so one bad photo no longer leaves a gap or a wild value.
3. **Tape values.** A typed tape value is kept as is, and also improves the related measurements that have not been taped.

Each row shows a ± range and where it came from: seen by the camera, worked out from the rest of the body, or a drafting rule. Armhole, bust-point gap and jacket length are drafting rules, because the survey has no direct equivalent.

### Rebuilding the body model

`lib/bodyModel.json` holds only averages and covariances, never individual records. It is built from the public ANSUR II files (4,082 men and 1,986 women, hand-measured):

```sh
python scripts/build-body-model.py MALE.csv FEMALE.csv
```

## Accuracy: what has and has not been checked

- On survey people left out of the model, with simulated camera noise and with height and weight given, typical errors were about 1 cm at the neck, shoulder and sleeve, 1.5 cm at the thigh, and 2 cm at the chest, belly and hip. Without weight, chest, belly and hip were about 2.5 cm.
- On rendered 3D bodies passed through the real pose model, typical error was 3–5% at the chest, 2–3% at the hip and 6–7% at the belly and thigh, which read high. The previous version was 8–10% off at the chest and often gave no answer.
- **It has not been validated on real people against a tape.** Measure with a tape before cutting cloth.
- The survey covers US Army adults. Children, pregnancy and unusual builds fall outside it, and proportions differ between populations.
- Loose clothing is read as body. Wear fitted clothes.

Front/side apparent-height differences above 12% show a notice; above 30%, combined circumferences from the camera are not used.

## Exports

Schema version 3 contains the chosen garment, its measurements with stable keys in centimetres, range, basis and status, plus profile and calibration details for each view. Editing a value keeps the original estimate and the difference from it.

## Privacy

Photos, masks and profiles stay in the memory of the browser tab. There are no accounts, uploads, analytics or browser storage. The camera stops after the scan, on cancelling, and when the page is hidden. Photos are kept until a new scan, reload or leaving the page so the lines can be adjusted. Exports never contain images or masks.

## Tests

Unit tests cover capture interruptions, framing, occlusion, contours, calibration, the body model and the garment lists. Browser tests cover the full scan with mocked poses, adjusting lines, garments, tape edits, export, print, camera permission and loading the real model on a fake camera.

## Interpreting the first tape comparison

The reported shoulder 33.57 vs 40 cm, sleeve 37.87 vs 52 cm, and chest 127.98 vs 115 cm have different error signs/magnitudes. A global height multiplier cannot correct them together. The export had no masks/photos or original frame dimensions, so the actual cause cannot be proven retrospectively. New diagnostics and controls address plausible endpoint, pose projection and contour contamination problems; they do not establish a reduction in real-user error until another tape comparison is made.
