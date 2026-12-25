# Solution Factory: Project Notes

## 1. Goal
Build a suite of AI web apps for document-heavy work (legal, real estate, grants, code review, outreach, field reports).
**Goal:** Earn recurring income by selling bulk document processing and report generation.

## 2. Technical Stack
- **Genkit server:** `solution-factory/apps/genkit-server` (port 3101, Dev UI on port 4000). A legacy Express server (`server.ts`, port 3400) still exists.
- **AI models:** ZhipuAI GLM-4.6V-Flash (`glm-4.6v-flash`) for chat and `embedding-3` (1024 dimensions) for embeddings.
- **Image generation:** Pollinations.ai URLs built in `visualForgeFlow`.
- **Access:** Cloudflare Tunnel for remote and mobile access.
- **Database:** Supabase with pgvector. Embeddings use 1024 dimensions.
- **Product metadata:** `POD_METADATA_INJECTOR.js` sends print-on-demand titles, tags, and descriptions to the browser form.
- **Analysis service:** FastAPI + LiteLLM in `solution-factory/services/analytic-service` (port 8000) for ingest, analysis, contradictions, and root-cause runs.
- **Startup:** `foundry.sh` starts and stops the analysis service, Genkit server, and Foundry Console together.

## 3. Products
1. **SPECTRE INTEL:** real estate discrepancy reports.
   - Example report: `audit_reports/discrepancies/30_Switch_Back_Ln_Audit.md`.
2. **FOUNDRY X:** style-cloning and social media writing.
   - Example asset: 7-tweet thread for "The Obsidian Scribe."
3. **NEURAL FORGE:** print-on-demand design assets.
   - Assets: 5 design manifests (Scribe, Sybil, Warden, Broboticus, Trap House) in `/pod_assets/`.

## 4. Notes
- **Debug log:** the root-cause log records the fix for the dimension-mismatch bug.
- **Fixed dimensions:** `embedding-3` is called with `dimensions: 1024` in `core/embeddings.py`, and the SQL search functions use `vector(1024)`. Keep these two values equal.
- **Cache busting:** the `v1.2` cache-busting change keeps the tunnel URL in sync.

## 5. Status [2026-02-13]
- Moved from system repair to asset production.
- Fixed the dimension mismatch in the analysis service.
- Connected the local engine to the internet for mobile testing.
- Cleaned secrets and pushed to GitHub.

**STATUS: READY TO USE.**
