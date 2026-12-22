# Phased Implementation Plan — Atelier Digital Wardrobe

Follow a **4-Phase Gate** for every slice:
1. **Plan/Verify:** Confirm exact files, schemas, and edge cases before editing.
2. **Build:** Implement only the scoped slice.
3. **Test:** Run unit/integration tests, typecheck, and lint; report exact command outputs.
4. **Audit:** Review diff for bugs, upload/MIME validation, N+1 queries, and edge cases before committing.

---

## Slice 0: Research, Repo Bootstrap & Local Infrastructure
**Goal:** Stand up the local Docker Compose environment, Next.js + shadcn/ui shell, Postgres + `pgvector`, and Python worker skeleton.

- **Deliverables:**
  - `docker-compose.yml` (`postgres:pgvector`, `ai-worker`, shared `./model_cache` volume, `./media` volume).
  - Next.js App Router + TypeScript + Tailwind + shadcn/ui + Framer Motion boilerplate with editorial typography (serif display + clean sans + tabular-nums).
  - Python FastAPI worker (`worker/`) with `concurrency = 1` job queue and health endpoint.
  - Database ORM setup + initial healthcheck route (`/api/health`).
  - Backup/restore CLI script (`scripts/backup.sh` dumping Postgres + archiving `media/`).
- **Acceptance Criteria:**
  - `docker compose up` starts DB + worker cleanly within 16 GB RAM budget.
  - `npm run typecheck && npm run lint && npm run build` pass.

---

## Slice 1: Wardrobe CRUD, Editorial Closet Grid & Progressive Garment Specs
**Goal:** Add, browse, filter, edit, and back up real clothes (Indian + Western) with optional detailed measurements, fabric specs, and tailoring queue support.

- **Schema (`wardrobe_items`):**
  - Core: `id`, `name`, `category`, `sub_category`, `occasion_bands[]`, `visual_weight`, `craft_origin`, `colors_lab` (JSONB), `original_image_path`, `cutout_image_path`, `image_sha256`, `wear_count`, `last_worn_at`, `tailoring_note`, `wear_test_status` (`trial_30d` | `core_staple` | `archived`), `user_confirmed_tags` (boolean).
  - Specs: `garment_specs` (JSONB: `measurements_cm`, `fabric`, `fit_confidence`).
- **UI & Flows:**
  - Editorial closet grid with filters (category, occasion, fabric/weather, visual weight, tailoring queue, wear-test status).
  - Upload modal with 1-tap category pills, progressive/optional category-specific measurement inputs (`cm`/`in` toggle), and fabric/stretch/drape selectors.
  - JSON export/import button for full wardrobe backup.
- **Tests:**
  - Unit tests for `cm`/`in` conversion, `fit_confidence` calculation, and upload MIME/size validation.

---

## Slice 2: Local Vision Pipeline (Background Removal, Color Extraction & VLM Tagging)
**Goal:** Automate clean garment cutouts, perceptual color swatches, and attribute suggestions without blocking the UI or overwriting user edits.

- **Worker Endpoints (`worker/`):**
  - `POST /jobs/cutout`: Runs `rembg` / BiRefNet -> saves clean cutout PNG/WebP to `media/cutouts/`.
  - `POST /jobs/tag`: Runs local quantized VLM -> returns strict JSON (`category`, `sub_category`, `visual_weight`, `craft_origin`, `fabric`, `occasion_bands`).
  - `POST /jobs/parse-size-chart`: Extracts garment measurements from pasted size-chart text or screenshot.
- **Deterministic Color Extraction:**
  - Extract dominant + accent colors in CIELAB (`culori`) from the cutout (ignoring transparent pixels).
- **UI & Flows:**
  - Async job status indicator on newly uploaded items.
  - Tag confirmation drawer showing AI suggestions vs. user-confirmed overrides + swatch strip.
  - SHA-256 memoization: re-uploading an identical image reuses cached cutout/tags.
- **Tests:**
  - Worker unit tests with sample images; verification that `user_confirmed_tags = true` fields are never overwritten.

---

## Slice 3: Body Profile, Ease Math, Proof-of-Wear & Indian + Western Outfit Engine
**Goal:** Turn body measurements, garment specs, weather, and real-world door logs into ranked outfits with an interactive lookbook canvas.

- **Schema:**
  - `body_profiles`: measurements in `cm`, `hairstyle`, `facial_hair`, `skin_undertone`, `contrast_level`, `fit_preference`, `home_city`, `home_lat`, `home_lon`, `measured_at`.
  - `wear_logs` & `style_weights`: tracks door-check outcomes (`kept`, `swapped_top`, `changed_shoes`, `wore_no_edits`), optional mirror photo path, and fit feedback (`too_tight`, `too_boxy`).
- **Deterministic Engines (`src/lib/engine/`):**
  - `proportions.ts`: Computes `chest_to_waist_delta`, `shoulder_to_hip_ratio`, rule-of-thirds balance, and garment-to-body ease adjusted for `stretch` and `drape`.
  - `color.ts`: CIELAB harmony scoring against user undertone and anchor/accent balance.
  - `weather.ts`: `WeatherProvider` (Open-Meteo + 30-min cache + offline fallback) scoring `feelsLike`, `humidity`, `precipProb`, and `day_to_evening_delta`.
  - `solver.ts`: Slot-based outfit generator (prioritizing proof-of-wear formulas + 1 stretch option) respecting Indian + Western rules (max 1–2 focal pieces, no forced hats/socks on kurtas/sandals, tailoring flags).
- **UI & Flows:**
  - **Fit & Proportion Report** tab (ratios, best necklines/rises, tailoring queue).
  - **Interactive Outfit Canvas:** Lock/swap individual slots (`Hat`/`Layer`/`Top`/`Bottom`/`Shoes`/`Socks`), live weather badge + **"Ignore weather (event/indoor AC)"** toggle, 1-tap **Door Log**, and **"Why This Works"** drawer.
- **Tests:**
  - Comprehensive Vitest suite with 25-item Indian + Western fixture wardrobe covering ease math, print-collision rejection, monsoon footwear penalties, and missing optional measurements.

---

## Slice 4: Wardrobe Gap Analysis & Alteration ROI ("What to Invest In")
**Goal:** Mathematically identify high-leverage wardrobe gaps and compare buying new vs. tailoring/re-pairing existing pieces.

- **Deterministic Gap & ROI Engine (`src/lib/engine/gaps.ts`):**
  - Build coverage matrix by `(category, occasion_band, weather_tag, visual_weight)` and color anchor/accent distribution.
  - Simulate virtual staple candidates against the user's closet to compute exact **unlock score** (new valid outfits + orphaned items rescued).
  - Compute **Alteration ROI** (`Buy new` vs. `Tailor existing` hem/waist/shoulder/sleeves vs. `Re-pair/dye` e.g. contrasting dupatta/layer).
- **Narrative Layer:**
  - Deterministic template summary + optional local LLM phrasing to rank top 3 investments and separate functional gaps from nice-to-haves.
- **UI:**
  - **Ghost/Gap Cards** rendered directly inside outfit previews + dedicated **Invest Next** report with Alteration ROI badges.
- **Tests:**
  - Unit tests verifying deterministic unlock counts, orphan-rescue detection, and alteration ROI ranking on fixture closets.

---

## Slice 5: Reference Board, A/B Taste Swipes & Moodboard-to-Closet
**Goal:** Upload inspiration outfit photos and train a lightweight local preference model via A/B swipes so the app learns visual taste without heavy LLM prose.

- **Schema:**
  - `style_references`: `id`, `image_path`, `sha256`, `label`, `occasion_tag`, `weight` (`0.0` muted, `1.0` normal, `1.5` favorite), `signature_json`, `created_at`.
  - `taste_swipes`: A/B preference pairs (`winner_id`, `loser_id`, `embedding_diff`, `created_at`).
- **Pipeline:**
  - Extract `style_signature` (slots, CIELAB palette roles, contrast, visual weight, vibe tags) + lightweight local embeddings (CLIP/SigLIP or color+texture features).
  - Fit a local logistic/ridge preference scorer from A/B swipes in milliseconds.
  - Match signature against user's closet to produce **Closest Match** + **"Gap to replicate"**.
- **UI:**
  - **Reference Board** tab, 2-minute **A/B Taste Swipe** deck, and **"Inspired by"** selector in the Outfit Canvas.
- **Tests:**
  - Unit tests for signature similarity scoring, A/B preference weight updates, and ensuring weather/proportion guardrails override single-photo overfitting.

---

## Slice 6: Pre-Purchase Sandbox, Capsule Diff & Council of Free Chats
**Goal:** Evaluate a garment before buying it with deterministic suitability/multiplier math, a Before/After Capsule Diff, and a zero-cost **Council of Free Chats** dossier/consensus workflow.

- **Schema & API:**
  - `candidate_checks`: temporary evaluation records (`status`: `evaluating` | `promoted` | `passed`).
  - `council_reviews`: stores pasted verdicts (`provider_label`, `raw_json_or_text`, `verdict`, `pros[]`, `risks[]`, `swap_suggestion`, `created_at`) linked to a `candidate_check_id` or `outfit_id`.
  - `POST /api/candidates/evaluate`: runs cutout + tag extraction + optional pasted size-chart measurements + deterministic scoring.
  - `POST /api/council/export`: builds a stripped, privacy-safe `dossier.json` + Markdown brief + selects 1–4 images for manual paste across 2–3 free web AI tiers.
  - `POST /api/council/merge`: deterministically computes **3 raw verdicts**, **combined consensus** (agreement score, shared warnings, dissent/split flags), and **best-of-3 / user-selected direction**.
- **Deterministic Verdict & Diff Engine (`src/lib/engine/candidate.ts`):**
  - Weighted subscores (`0–100`): Color fit, Proportion/Ease fit, Taste alignment, Multiplier gain -> combined into `suitability_pct` with explicit confidence caveat.
  - Computes **Before/After Capsule Diff** (`+1 item`, `monsoon-ready score delta`, `outfit_delta`, `rescued_item_ids`, `duplicate_of_id`) and **30-day wear-test** promotion on **"Move to Closet"**.
- **UI:**
  - Upload dropzone + "Paste Size Chart" helper + Before/After Capsule Diff + **Council of Free Chats** tab (Copy Brief, Paste 3 Replies, Side-by-Side Raw / Consensus / Best-of-3 selector, and "Promote Rule/Override").
- **Tests:**
  - Unit tests verifying `outfit_delta >= 0`, duplicate detection, zero mutation of `wardrobe_items` during evaluation, EXIF stripping on export, and council consensus/dissent merging.