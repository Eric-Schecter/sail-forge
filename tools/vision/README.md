# Local image design

Pages accepts **one image, a text brief, or both**. Adding a picture starts recognition. Only the Generate button or Enter builds a ship. Remove the image to keep just the text, or clear the text to build from the image alone. Both inputs stay in the browser.

With both inputs, the retrieved and measured image plan is the reference for the existing BGE text encoder, V3 edit head and V4 style head. The reference features come from the actual plan, so no new text lookup can replace the hull. Explicit commands take priority over edit predictions. For implicit changes, the part must be mentioned and the edit score must pass a heuristic threshold of 0.80 plus 0.17 times visual confidence. Geometry constraints and existing part locks apply at the end. Style changes can affect trim, pigments and surface wear. The image classifier and the edit head have separate scores, so these thresholds are heuristics, not a calibrated joint probability.

The reading records the source image measurements, their final values, and a fusion summary. Accepted edits list implicit structural suggestions. Explicit instructions can still change the ship when this list is empty. General prose, conflicting instructions and unsupported edits can leave some parts unchanged. Run `npm run vision:brief-check` to test the merge with simulated predictions. The browser checks in `npm run test:retrieval` exercise actual image and text inference with the preview server running.

## Build

Run from the repository root after installing the usual npm dependencies. Only the first two commands require access to model hosts on a clean machine. The training steps are optional.

```sh
npm run atlas:assets
npm run vision:assets
npm run build:pages
node tools/roles/glm-local.mjs --retrieval
```

The two inference paths share ONNX Runtime WASM. The image worker, DINOv2 weights, gallery and visual head load on attachment only. The HTML manifest pins every asset by SHA-256. The browser can reuse verified bytes on HTTPS or localhost. Deploy the complete generated `dist/pages` directory. Never commit the ONNX cache.

## Routing and visual inspiration

The image worker transfers its existing 224 × 224 crop and valid bounds with the DINOv2 features. With a crop present, a maximum gallery cosine below 0.50 routes to inspiration before the ship-specific heads. The threshold is a heuristic checked against local ship and non-ship examples. It cannot guarantee correct routing of a novel vessel, a busy scene or an illustration. Feature-only replays without a crop retain the structural path.

Inspiration compares foreground patch descriptors with the image perimeter and samples colors within the valid bounds. Weighted extents, bilateral symmetry, edge directions and texture density give a design query. The query ranks the masted cards by aspect, hull height, stern height, mast height, sail family and decoration. The closest card supplies the rig and baseline geometry. Bounded changes adjust its hull, towers, mast proportions, cloth and trim. Weak silhouettes retain the base geometry. Sparse highlights on a dark background can generate a woven pattern from their density. These mappings use hand-designed rules and the frozen encoder. They do not classify object identities or require additional weights.

For this path, `retrieval.match` is `inspiration`, and `vision.inspiration` contains the original gallery cosine and visual traits. Reference costs measure design distance. Derived fields have `mask=false` to distinguish design choices from ship measurements. The crop is discarded after analysis. The generated plan, including any procedural pattern density, suffices for later edits and GLB export.

## Unified vision MLP V2

The V2 comparison build keeps the existing image encoder, retrieval index, non-ship route, fusion rules and geometry builder. The release manifest selects exactly one classifier configuration. Pages uses calibrated V3 with sail contour recognition. Build and preview V2 separately with the commands below. All training and evaluation commands run from the repository root.

```sh
# After preparing the original, rig and blind fixtures described below
node tools/vision/render.mjs --unified-train
node tools/vision/render.mjs --unified-variants
node tools/vision/render.mjs --fusion-holdout
python tools/vision/patches.py original rig blind unified/pairs unified/variants fusion/holdout
python tools/vision/train_unified.py
node tools/vision/check-unified.mjs --val
node tools/vision/check-unified-local.mjs
npm run build:vision-v2
npm run start:vision-v2
```

The V2 site is written to `research/vision/unified/after`. The local V2 preview defaults to port 5227. With the weights frozen, use `npm run vision:compare` to replay stored descriptors and `npm run vision:compare-browser` to run the Chrome image worker. Both comparisons use the same input features and assembly seed for both versions. The browser comparison runs the two readers in a test harness. Each actual application loads only its own classifier assets.

V2 has a single hidden layer shared across scene and mast queries. Each row combines a 384-value CLS token, retrieval context, a 384-value spatial descriptor and five position features. The scene row uses mean patch features and predicts whole-ship parameters and coarse sail labels. A linear projection fitted to mast positions estimates where to pool each mast after count fusion. Each mast row emphasizes that neighborhood and retains the scene context. Every row uses the same two dense matrices. The regional and global predictions are correlated, and both go through the same probability pooling as V1.

Training masks unrelated outputs for each query and applies extra weight to the changed mast of a matched pair. Position supervision from projected geometry is confined to training. Validation uses predicted positions and selects a checkpoint and temperatures. The deployed weights are stored as binary16 and decoded to float32. Use `--data base` to train V2 on the original training images, `--data pairs` to add 1,320 counterfactual pairs covering all 21 combinations of seven labels, and `--data all` (default) to also add 1,536 edited rig and color views. Use `--output` to keep ablation checkpoints separate. The default training set contains 7,800 images. The 1,208 validation images and 2,032 test images are excluded from training.

The local check swaps 18 of the 256 patch descriptors on a validation pair with a fixed CLS token. It checks the retrieval results, the ordered sail labels and the rig lock. Patch tokens carry context from the rest of the image. This intervention demonstrates sensitivity to the supplied region, not pixel segmentation accuracy.

For the separate transfer experiment, run `python tools/vision/train_transfer.py` after the default V2 training. Its single hidden layer keeps the original global input weights, biases and output columns. Scene queries set the added channels to zero. Mast queries combine the original inputs with the newly trained spatial channels and use the new sail columns. The script writes `research/vision/unified/transfer.json` and leaves the V2 preview unchanged. Run `node tools/vision/check-unified-browser.mjs --transfer` for a separate results file. This follow-up explored regressions seen in the user references. Treat it as exploratory, since the initial comparison was already known.

## Cross-style visual MLP V3

Keep the original V2 weights, token cache and split manifests. Generate the additional datasets from numeric plans, then run the same 224-unit scene and region network. All inputs are synthetic. The optional game screenshots stay outside the training and validation readers.

```sh
node tools/vision/render.mjs --style
node tools/vision/draw-style.mjs
python tools/vision/patches.py style style/profiles
python tools/vision/train_style.py
node tools/vision/check-unified.mjs --style --val
npm run build:vision-v3
npm run start:vision-v3
# After freezing the weights
npm run vision:style-compare
```

The additional 3D data uses four lighting and material treatments for training (1,536 images), a separate dawn treatment for validation (256) and two held-out treatments for testing (512). Plan seeds, camera views and appearances stay in their assigned splits. An independent profile renderer draws 2,048 training images with simplified hulls, canvas, heraldry and different backgrounds. It samples sails separately from the hull class and derives supervision boxes from the rendered corners. These drawings approximate the geometry, so the complete 3D scenes carry more weight in the global objective. Training rejects excessive clipping. The split check rejects duplicates and reused seeds.

The unchanged encoder, gallery, label set, fusion and geometry builder are shared with V2. The checkpoint uses the V2 binary layout with revision 3. The candidate build loads only `vision-style.json` as the MLP and serves `research/vision/style/after` at port 5228. The V2 preview remains separate. Report the two new test treatments separately from the previous 2,032 images. They measure unseen appearances of familiar hull families. Neither the synthetic benchmark nor two individual references estimate accuracy on photographs.

## V3 confidence calibration

The optional calibrated build uses the same V3 weights and gallery. It reads a narrower and a wider region of the existing DINO patch grid around each predicted mast. These are additional queries of the shared MLP, with no second image encoding. The unmodified V3 build remains on port 5228. The calibrated preview uses port 5229.

```sh
# With the V3 validation images, token cache and frozen weights present
node tools/vision/calibration-data.mjs
node tools/vision/fit-sail-calibration.mjs
# Write the fitted constants only when intentionally recalibrating
node tools/vision/fit-sail-calibration.mjs --write
node tools/vision/check-calibration.mjs --validation
npm run build:vision-calibrated
npm run start:vision-calibrated
```

The local confidence estimates whether the most likely **sail family** at the original crop is correct. All square tiers count as one family. A logistic model uses agreement across the three crops, the whole-image and retrieved votes, projected mast spacing, viewing angle, gallery similarity and repeated contradictions. Its coefficients are shared across classes. The gallery similarity ramp, crop widths, spacing scale and treatment of repeated conflicts are engineering choices. They are separate from the fitted coefficients.

The final family uses a nonnegative weighted sum of log probabilities with a small floor. The displayed weights are normalized coefficients for those log probabilities. The three crop contributions are grouped as local. The final confidence is the winning family's probability. Horizontal sail tiers still use the original V3 decision, so a high family confidence says nothing about exact tier count. No changes are made to the global mast count, hull choice, non-ship routing, editing locks or export.

The fitting script uses 1,464 validation images. Correct-count, nonempty predictions supply the 2,861 labeled mast observations for calibration. Four folds hold out entire hull families for this step. This grouped check evaluates the calibration procedure on validation data already used to select the base model, separate from the browser tests.

```sh
# Standard browser comparison against V3
node tools/vision/check-unified-browser.mjs --calibrated
# Separate overcast holdout created after freezing the follow-up candidate
node tools/vision/render.mjs --calibration-holdout
node tools/vision/check-unified-browser.mjs --calibrated --fresh
```

The browser runs the original and calibrated decisions on identical raw predictions. The established test sets were replayed after an initial prototype also changed tier fusion. The follow-up retained the original tier rule and attenuated correlated local votes under disagreement. Keep replay results separate from the fresh holdout and both user references. The reference images have no individual ground truth labels. Brier score and ten-bin expected calibration error use family correctness on aligned mast counts. Report end-to-end rig accuracy separately, with incorrect counts still counted as failures.

## Visible sail contours

The Pages build and the preview at `http://127.0.0.1:5230/` use calibrated V3 and a small linear readout of the same DINO patch tokens. The calibrated build at port 5229 is the control. The contour model loads with the image branch. Both versions keep the same gallery, mast count, global predictions, non-ship routing, editing locks and 3D generator.

```sh
npm run build:vision-contour
npm run start:vision-contour
```

Each 14 × 14 patch estimates canvas coverage in four subcells, a soft distribution over seven sail types, and a vector towards its supporting mast. Adjacent masts compete for the visible patches. Five overlapping height bands measure width and center displacement across the resulting silhouette. Regularized linear classifiers combine this profile with the patch votes to estimate the sail family and the conditional tier count. The 32 × 32 mask measures projected fabric area. It cannot recover the hidden side of a sail.

Training replays the existing paired, rig and style renders. The depth pass labels visible canvas by mast, with no credit for flags, stays, jibs, the hull or hidden cloth. The training set contains 5,496 frames and 12,384 mast labels. The profile fit uses the frozen locator with the labeled count. Inference uses the predicted count. The 696 validation masks measure foreground overlap and set temperatures. The existing 1,464 validation images are reused to select blending weights. None of these are independent test scores.

```sh
# Requires the V3 training frames and token cache, and calibrated/validation.json
node tools/vision/render.mjs --contour-masks
python tools/vision/train_contour.py
node tools/vision/contour-features.mjs
python tools/vision/fit_profiles.py
node tools/vision/check-contour.mjs
```

The ordinary maximum profile contributions are 40% for family and 50% for tiers. Visible area and separation reduce them. Under foreshortening, confident matching families on nearby masts and a weak gallery match allow up to 70% family weight. When the family changes to square the new conditional tier estimate can also receive up to 70%. The gates and spatial bandwidths are engineering choices. The family confidence is a model score, separate from tier certainty. An absent or empty mask preserves the previous decision.

```sh
# Rebuild the contour preview if weights changed. Freeze before creating the holdout.
node tools/vision/render.mjs --contour-holdout
node tools/vision/check-unified-browser.mjs --contour
node tools/vision/check-unified-browser.mjs --contour --fresh
node tools/vision/check-reference-stability.mjs
```

The paired browser run replays 2,800 prior test images. The new split covers 64 known ship families in four views each under different lighting. The two user references informed development and are excluded from model fitting and benchmark rates. Their resize and compression checks are correlated repeats of two examples. No raw user images are required by the deployed application.

## Image evidence

A worker letterboxes the source on grey at 224 × 224, applies ImageNet channel normalization and returns a unit-length 384-component CLS vector from [DINOv2 Small](https://huggingface.co/facebook/dinov2-small). The gallery stores 8 quantized views for each of 64 procedural hulls. Each card gets its maximum cosine across views. The top three cards contribute a weighted average of their rig, deck, color and dimension features to the MLP. This model also receives the original vector. Its 224 hidden units share a representation across classification and regression heads.

The selected card supplies the initial hull and unobserved details. The network can revise the card, mast count, individual sails, rowing presence, battery tiers, sail color, aspect ratio, maximum mast height and sail width, and heights of both castles. A strongly separated nearest match or a weak class prediction retains the retrieval winner. Geometry limits, locks and the standard builder apply afterward. Absolute length, exact oar count, emblems and ornament details are design choices inherited or derived from the card.

The local sail classifier shares the same DINOv2 forward pass. A linear model maps the CLS descriptor and a 4 × 4 grid of pooled patches to projected aft, middle and fore mast centres. A shared MLP reads a small region of the 16 × 16 patch grid around each interpolated mast. The mast count is resolved before the regions are sampled.

Fusion pools the distributions from the retrieved cards, the global MLP and the local sail classifier. Each field gets its own normalized weights based on support, visibility and confidence. The global MLP already sees retrieval context, so the three votes are correlated. Missing sources get zero weight. Only the retrieval and global branches predict mast count, rowing, battery tiers, sail color and dimensions. Numeric adjustments are bounded around the chosen hull.

Each mast gets two decisions. The first combines all four square sail heights into one family alongside lateen, lug and gaff sails. The second decides the tier count for a square sail. Strong foreshortening or conflicting overlapping regions reduce local influence. Overlapping regions never vote on tiers. If neither the base nor the global prediction suggests a square sail there, a newly selected square sail in an overlap defaults to one tier.

The prepared result uses the following fusion interface.

| Property | Meaning |
| --- | --- |
| `plan` | Normalized input shared by the image and text builders |
| `references`, `vision.anchor` | Top three visual neighbors and the final hull ID |
| `vision.heads` | Predictions and confidence before geometry constraints. Ignore per-mast slots beyond the chosen mast count |
| `vision.fields[path]` | Predicted, baseline and final values, confidence, visibility, source and mask |
| `vision.support` | Similarity support relative to the validation distribution |
| `vision.sails` | Per-mast projected centres and local predictions before overlap and confidence checks |
| `vision.fields[path].weights` | Relative contributions of `rag`, `global` and `local` before constraints. For sails these apply to the family |
| `vision.fields[path].tierWeights`, `tierConfidence` | Separate weights and confidence for a resolved square sail tier count |

Future text and image fusion should use only fields with `mask=true`, prioritize explicit edits and respect locks. The `evidence=fusion` fields record pre-constraint contributions. When `tiersInferred` is true, trust only the family and leave tier count open to text instructions. Missing keys have no direct image evidence. The `source` values are `vision`, `template`, `derived`, `constraint` or `locked`. Aggregate keys include `aspect`, `rowing`, `rig.height` and `rig.width`. Visibility is an estimate based on camera angle. Classification scores use validation temperatures. Regression scores start with the validation fraction within each named tolerance. Weak similarity and foreshortening reduce the scores. These estimates do not establish real-world accuracy or detect non-ship inputs.

## Reproduce

Use Chrome, Python with NumPy, Pillow and ONNX Runtime CPU, and the same pinned quantized ONNX file as Pages. Generated data lives under the ignored `research/vision` directory. The renderer checks recipes on resume. Use a fresh output directory if changing geometry or labels.

```sh
npm run vision:render
python tools/vision/embed.py
python tools/vision/train.py
node tools/vision/render.mjs --blind
python tools/vision/embed.py --blind
node tools/vision/render.mjs --rig
python tools/vision/patches.py original blind rig
python tools/vision/train_rig.py
node tools/vision/check-weights.mjs
node tools/vision/check-inspiration.mjs
npm run vision:check
node tools/vision/check.mjs --blind
npm run vision:rig-check
npm run build:pages
npm run vision:bench -- --runs 3
```

The renderer uses 512 gallery, 2,304 training, 768 validation and 768 test images. A further 384 images use a separate evaluation seed and half have modified rigs. Every view of a generated ship stays in one split. All splits cover the same 64 hull families. These tests measure generalization to new variants and viewpoints of known types. They do not establish open-world photo accuracy. A rig is correct only if the count and every ordered sail type including tiers match.

The rig split adds 660 training, 220 validation and 220 test pairs across 55 masted hulls. Each pair shares its camera, lighting and hull, and changes only one sail type. The rig test requires the correct mast count before crediting the target sail. It reports both family and exact tier accuracy, along with unchanged neighbors.

For a paired fusion comparison, save the previous `src/roles/vision` directory as `research/vision/fusion/before-src` before changing the algorithm. Run the following after preparing the usual test sets. The extra holdout uses a separate seed with 220 pairs spanning all seven sail labels. Keep it out of training and weight selection.

```sh
node tools/vision/render.mjs --fusion-holdout
python tools/vision/patches.py fusion/holdout
node tools/vision/check-fusion.mjs --before research/vision/fusion/before-src --holdout research/vision/fusion/holdout
```

The comparison reuses identical cached features and models for both versions. It writes per-image predictions, weights and transitions to `research/vision/fusion/scores.json`. Test browser decoding separately, since the cached Python embeddings and the browser worker can yield different decisions near class boundaries.

The optional `--screens research/three-hulls/visual/overview` benchmark input uses 18 previously captured Nova views and compares the legacy local silhouette detector, retrieval and the full model. These local fixtures are not required by the static release. Network tests use a loopback server, gzip bodies, 20 Mbps down, 40 ms latency and a disabled HTTP cache. The Cache API remains enabled. Timing ends when image analysis finishes, before construction starts.
