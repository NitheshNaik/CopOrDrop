# CopOrDrop

Local-first personal wardrobe and AI stylist. See `CLAUDE.md` for product rules and `docs/plan.md` for the slice plan.

## Architecture (local)

| Piece | Runs where | Port |
|---|---|---|
| Next.js app (UI + API) | Natively on Windows (`npm run dev`) | 3000 |
| Postgres 17 + pgvector | Docker (`db`) — data in the named volume `copordrop_pgdata` | 127.0.0.1:5432 |
| Python AI worker (FastAPI, single-job queue) | Docker (`worker`) | 127.0.0.1:8000 |
| Ollama | Natively on Windows, reached from the worker via `host.docker.internal:11434` | 11434 |

Folders mounted into the worker: `./media` → `/media`, `./model_cache` → `/models` (all model weights live here, never inside images).

## One-time Windows setup

1. **Limit WSL2 memory**: create `%USERPROFILE%\.wslconfig` (see below), then run `wsl --shutdown`.
2. **Move the Docker disk image to D:**: Docker Desktop → Settings → Resources → Advanced → Disk image location.
3. `copy .env.example .env`
4. `npm install`
5. **Ollama** (local vision model for tags and size charts): install Ollama for Windows (version 0.12.7 or newer), then run
   `ollama pull qwen3-vl:4b-instruct-q4_K_M` (about 3.3 GB). To keep weights on D:, set the user environment variable
   `OLLAMA_MODELS=D:\ollama\models` before pulling.

`.wslconfig` for a 16 GB laptop:

```ini
[wsl2]
memory=6GB
processors=8
swap=4GB
swapFile=D:\\WSL\\swap.vhdx

[experimental]
autoMemoryReclaim=gradual
sparseVhd=true
```

## Daily commands

| Task | Command |
|---|---|
| Start DB + worker | `docker compose up -d` |
| Apply migrations | `npm run db:migrate` |
| Dev server | `npm run dev` → http://localhost:3000 |
| Health | http://localhost:3000/api/health |
| JS tests | `npm test` |
| Worker tests | `npm run test:worker` |
| Typecheck / lint / build | `npm run typecheck`, `npm run lint`, `npm run build` |
| Backup | `npm run backup` → `backups/<timestamp>/` |
| Restore | `npm run restore -- backups/<timestamp>` |
| Stop | `docker compose down` (add `-v` only if you want to **delete** the database) |

## How the AI steps run

- Uploading a garment queues two jobs in Postgres (`ai_jobs`): background removal (rembg ISNet, about 170 MB, downloaded
  to `model_cache/` on first use) and tagging (Ollama). The worker runs **one job at a time**.
- Results are copied onto the garment when the closet next loads. AI values fill only empty fields and are marked
  "AI suggested"; fields you have set or confirmed are never changed (differences show up as proposals).
- The same photo never runs twice: results are reused by SHA-256 unless you press **Re-run AI**.
- Without Ollama running, tagging fails with a clear message and everything else keeps working.
- Compare cut-out models on your own photos: put them in `media/candidates/bench-in/`, then run
  `docker compose exec worker python -m scripts.bench_cutout /media/candidates/bench-in isnet-general-use birefnet-general-lite`
  (Git Bash: prefix with `MSYS_NO_PATHCONV=1`). Cut-outs land in `media/candidates/bench-out/<model>/`.

## Notes

- Use `127.0.0.1` rather than `localhost` in `.env`: on Windows, Node may try IPv6 `::1` first, and Docker only publishes on IPv4.
- The worker reloads on code changes via polling (Windows folder mounts don't forward file events into WSL2).
- Backups contain your photos and database; they're gitignored. Copy them somewhere safe (external drive).
