# CopOrDrop — Local Personal Digital Wardrobe & AI Stylist

## 1. Mission & Product Philosophy
Build a **local-first, uncompromised personal digital wardrobe and styling system** tailored for real-life **Indian + Western / Indo-Western** dressing, combined with a **zero-cost Council of Free Chats** escalation workflow for high-stakes taste and purchase verdicts.

- **Deterministic math first, LLM second:** Color harmony (CIELAB), garment-to-body ease, slot validity, outfit combinatorics, alteration ROI, and gap/multiplier counts MUST be computed deterministically in code and unit-tested. Local LLMs are used strictly for structured attribute extraction, short template-backed UI notes, and dossier packing—never for counting combinations or guessing raw percentages.
- **Zero-cost multi-model council (human-assisted):** For big purchases, weddings/festive looks, or borderline verdicts, export a compact dossier packet (`dossier.json` + Markdown brief + 1–4 stripped images) for manual paste across 2–3 free web AI tiers (e.g., Claude, Gemini, ChatGPT), then paste responses back to view **3 raw verdicts**, **combined consensus**, and **best-of-3 / user-selected direction**.
- **Editorial, premium UX:** Design like a luxury fashion lookbook—warm neutrals, crisp hairlines, refined serif display headings paired with clean sans-serif body text and tabular numbers. No generic SaaS dashboards.
- **No free-tier compromises:** This app runs locally for personal use. Store full-resolution originals alongside clean cutouts; impose zero artificial item caps or cloud-quota workarounds.

---

## 2. Target Hardware & Local Runtime Constraints
- **Host machine:** AMD Ryzen 5 5000 series, 16 GB RAM, 512 GB SSD (CPU-focused local execution).
- **RAM protection:** Run a **single AI worker queue (`concurrency = 1`)** so background removal and VLM/LLM inference never overlap and thrash 16 GB RAM.
- **Disk hygiene:** Store all AI model weights in a **single shared local cache directory** (mounted into Docker if containerized; never bake weights into Docker images). Use quantized (Q4) models for local VLM/LLM tasks. Keep total footprint lean (~8–14 GB target).
- **Non-blocking UI:** Heavy image cutouts and VLM tagging run asynchronously in the Python worker; Next.js API routes must stay fast and responsive.

---

## 3. Tech Stack
- **Frontend & BFF:** Next.js (App Router), TypeScript (strict), Tailwind CSS, shadcn/ui (Radix primitives), Framer Motion.
- **Database:** Local PostgreSQL + `pgvector` (via Docker Compose), Prisma or Drizzle ORM with versioned migrations.
- **Media Storage:** Local filesystem (`./media/originals`, `./media/cutouts`, `./media/references`, `./media/candidates`) served via authenticated/local route handlers.
- **AI / Vision Worker:** Python (FastAPI + single-worker queue):
  - Background removal: `rembg` / BiRefNet (clean edges on hats, straps, shoes, knitwear).
  - Vision tagging & size-chart parsing: Local quantized VLM via Ollama / `llama.cpp` returning strict JSON.
  - Lightweight embeddings & A/B taste model: Local CLIP/SigLIP or color+texture embeddings + logistic/ridge preference fit (zero RAM thrashing).
  - Optional local prose fallback: Quantized instruct LLM (3B–8B Q4) behind a swappable `LLMProvider` interface, with deterministic template fallbacks if offline.
- **Color & Weather:**
  - Color math: `culori` (CIELAB / OKLCH / HSL perceptual color space—never raw hex distance).
  - Weather: `Open-Meteo` behind a `WeatherProvider` interface with 10–60 min caching and offline fallback.

---

## 4. Core Domain Rules & Invariants

### A. Privacy & Data Integrity
- Never log raw user photos, body measurements, or PII in console logs, error trackers, or external API calls.
- All user closet photos and measurements remain strictly local.
- Hash every uploaded image (`SHA-256`) to deduplicate uploads and memoize/cache AI tags and explanations.
- **User overrides are sacred:** AI tags are suggestions; once a user edits a tag, measurement, or color swatch, re-running AI pipelines must never silently overwrite user-confirmed fields.
- Provide **one-click local backups** (Postgres dump + `media/` archive + JSON export/import).

### B. Council of Free Chats & External Escalation Rules
- **No silent API scraping or headless browser automation:** Keep external multi-model reviews strictly human-assisted (copy/paste dossier + images) or explicitly opt-in BYOK API calls (disabled by default).
- **Redaction guard:** Strip EXIF/GPS metadata and optional PII before exporting any dossier packet.
- **Authority boundary:** External models critique *taste, drape, fabric nuance, and cultural fit*; they cannot silently rewrite `wear_logs`, fake `outfit_delta`, or bypass hard ease/weather guardrails.
- **Rule Challenger loop:** Approved insights from council reviews may be promoted into scoped `style_weights` overrides or unit-test fixtures—never applied blindly.

### C. Wardrobe & Indian + Western Styling Rules
- **Supported categories:**
  - Western: `shirt`, `tshirt`, `pants`, `shorts`, `outerwear`, `shoes`, `socks`, `hat`, `accessory`.
  - Indian / Fusion: `kurta` (`long_kurta`, `short_kurta`), `dupatta`, `ethnic_bottom` (`pyjama`, `palazzo`, `dhoti_tapered`). No Nehru jacket category (dropped by the owner; old data maps to `outerwear`).
  - Footwear tiers: `sneakers`, `loafers`, `formal_leather`, `sandals_juttis_kolhapuris`, `boots`.
- **Visual weight & craft rules:** Tag `visual_weight` (`plain`, `subtle_weave`, `block_print`, `embroidery`, `metallic_border`) and `craft_origin` (cotton, linen, khadi, ikat, chanderi, etc.). Enforce a **max 1–2 focal/statement pieces** rule to prevent print/embroidery collisions.
- **No Western-only slot forcing:** Never force `hat` or `socks` onto kurtas, sandals/juttis, or festive wear.
- **Occasion bands:** `daily_errand`, `work_smart`, `casual_hangout`, `festive_day`, `wedding_evening`.

### D. Body Proportions, Garment Fit & Alteration ROI
- Store all body and garment measurements normalized in **`cm`** (UI supports `cm`/`in` toggle).
- **Body profile:** `height_cm`, `chest_cm`, `waist_cm`, `hip_seat_cm`, `shoulder_width_cm`, plus optional `inseam_cm`, `neck_cm`, `arm_length_cm`, `hairstyle`, `facial_hair`, `skin_undertone`, `contrast_level`, `fit_preference` (`tailored`, `relaxed`, `boxy`, `editorial`), and `measured_at`.
- **Derived ratios:** Compute `chest_to_waist_delta`, `shoulder_to_hip_ratio`, and vertical rule-of-thirds balance deterministically. Frame all proportion insights as styling heuristics—never medical or body-judgment language.
- **Garment specs (`garment_specs` JSONB):** Category-specific flat/garment measurements + fabric (`primary`, `blend_notes`, `weight_tier`, `stretch`, `drape`, `shrinkage_risk`) + `fit_confidence` (`low` | `medium` | `high`).
- **Ease & fabric math:** `ease = garment_dim - body_dim` (converting flat widths × 2). Adjust target ease bands by `stretch` (knits tolerate lower/negative ease; zero-stretch woven cotton/khadi requires positive ease) and `drape` (structured vs. fluid).
- **Alteration ROI:** Always evaluate `Buy new` vs. `Tailor existing` (hem, waist suppression, shoulder/sleeve adjustments) vs. `Re-pair/dye` (e.g., contrasting dupatta/layer) before recommending a purchase.

### E. Weather-Aware Scoring & Proof-of-Wear
- Default to saved home coordinates/city in user profile; support optional one-click `navigator.geolocation`.
- Score using `apparent_temperature` (feels-like), `humidity`, `precipitation_probability`, and `day_to_evening_delta` (suggest removable layers like overshirts/light jackets when evenings cool).
- Treat weather as a **soft score boost/penalty** by default, with an explicit **"Ignore weather (event/indoor AC)"** toggle.
- **Proof-of-wear priority:** Surface real-world wear logs (`kept`, `swapped_top`, `changed_shoes`) and 30-day wear-test status for new purchases over purely simulated combinations.

### E2. Scoring Invariants
- **Score = quality, not rotation:** the outfit score is colour, weather, fit, wear history, taste and reference. Rotation (days since worn) only nudges list order (`ROTATION_POINTS`), never the score.
- **Untagged pieces are everyday wear:** no occasion set ⇒ usable for `daily_errand` and `casual_hangout` only (`UNTAGGED_OCCASIONS` in `src/lib/engine/look.ts`).
- **One definition of a look:** `src/lib/engine/look.ts` holds the hard look rules shared by the solver (what it recommends) and the gap/candidate engines (what `outfit_delta` counts). Never add a rule to one side only.
- **Fit trust follows `fit_confidence`:** partial measurements pull fit toward neutral (`trustedFit`) and lower verdict confidence.
- **Council rules are scoped:** a promoted rule changes one weight only for looks with its category and/or occasion; it never changes global `style_weights`.
- **Calibration:** the Outfits page checks scores against door swaps (`src/lib/engine/calibration.ts`); wear history is excluded there so it can't grade itself.

### F. Reference Board & Pre-Purchase Sandbox
- **Reference outfits (`style_references`):** Extract a `style_signature` (slots, CIELAB palette roles, contrast, visual weight, vibe tags) to match against the user's closet and surface **"Gap to replicate"**. Never let 1–2 pinned references override hard weather/proportion rules.
- **Pre-purchase check (`candidate_checks`):** Strictly non-destructive (must never mutate `wardrobe_items` or `wear_logs`). Compute deterministic `suitability_pct`, `outfit_delta` (`+N` new outfits), `rescued_item_ids`, `duplicate_of_id`, and **Before/After Capsule Diff** before generating narratives or council packets. Support one-click **"Move to Closet"** or **"Pass"**.

---

## 5. Engineering Workflow & Commands
- **Work in bounded vertical slices** defined in `docs/plan.md`. Never implement future slices prematurely.
- **Ask before adding new dependencies.**
- **Every slice requires:**
  1. Schema/migration updates (if applicable)
  2. Deterministic unit tests + JSON fixtures for core logic (color math, ease math, slot solver, multiplier/gap math, council consensus merger)
  3. Clean typecheck, lint, and build verification before marking done
- **Commands:**
  - Dev: `docker compose up -d && npm run db:migrate && npm run dev`
  - Test: `npm test` (Vitest) & `npm run test:worker` (pytest inside the worker container, Python 3.12)
  - Typecheck: `npm run typecheck`
  - Lint: `npm run lint`
  - Build: `npm run build`
  - Migrations: `npm run db:generate` (from `src/lib/db/schema.ts`), `npm run db:migrate`
  - Backup/restore: `npm run backup`, `npm run restore -- backups/<timestamp>`
- **Windows notes:** Next.js runs natively; only `db` + `worker` run in Docker. Use `127.0.0.1` (not `localhost`) in `.env`. Postgres data lives in a named Docker volume, never a bind mount. Ollama (Slice 2+) runs natively on Windows and is reached via `host.docker.internal:11434`.
