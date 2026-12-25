# 🚀 Solution Factory: AI Monetization Suite

Welcome to the **Solution Factory**, a modular monorepo designed to build and scale high-value AI software solutions for professional industries. This project utilizes a shared infrastructure to rapidly deploy "Generator" and "Analyzer" tools powered by Next.js, Supabase, ZhipuAI, and Stripe.

---

## 📂 Project Structure

The project is organized as a **pnpm workspace** to allow for shared packages and independent application deployments.

### 🏗️ Shared Packages (`/packages`)
- **`payments`**: A shared library handling Stripe Checkout sessions and subscription management. It ensures a single "Pro" subscription unlocks every tool in the factory.

### 📱 Applications (`/apps`)
1. **`foundry-x` (Twitter Factory)**:
   - **Purpose**: Generates viral Twitter threads from topics or URLs.
   - **Key Features**: Single generation, Voice Lab integration, and Bulk Mode.
2. **`real-estate-generator` (Real Estate Factory)**:
   - **Purpose**: Creates high-converting property descriptions for realtors.
   - **Key Features**: CSV upload for inventory processing, multi-column field mapping.
3. **`cold-email-generator` (Email Factory)**:
   - **Purpose**: Writes hyper-personalized cold outreach emails.
   - **Key Features**: Prospect list processing, variable value-proposition mapping.

### 🧰 Other Apps
- **Analyzer apps** (`code-reviewer`, `grant-assistant`, `legal-summarizer`, `foundry-console`, `spectre-intel-app`): tools that upload documents, digest them through the Python analysis service, and answer with page-level citations.
- **Report apps** (`construction-report`, `field-service-report`, `logistics-optimizer`): field capture and route optimization tools.
- **`template-base`**: starter for new apps.

---

## 🛠️ Core Modules & Utilities

### 🎙️ The Voice Lab (Writing Style)
Located at `/voice-lab` in every app, this is our "hardest to build" competitive feature.
- **How it works**: Users provide 3-5 writing samples.
- **Tech**: Uses **Few-Shot Prompting**. The ZhipuAI model reads these samples and mimics the user’s specific cadence, vocabulary, and rhythm.
- **Database**: Stores data in `voice_profiles` and `voice_samples` tables.

### 🏭 The Factory (Bulk Mode)
Located in the "Bulk Mode" tab of each generator.
- **How it works**: Upload a CSV -> Map the columns -> Process sequentially.
- **Tech**: Uses `PapaParse` for browser-side CSV processing and a recursive loop to manage API rate limits.
- **Safety**: Automatically stops if a user hits their free-tier usage limit.

### 💳 Monetization & Gating
- **Free Tier**: Limited to 3 generations per day across all tools (tracked via `usage_logs`).
- **Pro Tier**: $29/mo for unlimited access, Bulk Mode, and Voice Lab training.
- **Webhooks**: Automated via `/api/webhooks/stripe`, using the `SUPABASE_SERVICE_ROLE_KEY` to bypass RLS for administrative updates.

---

## 🚀 Getting Started

### 1. Database Setup (new Supabase project)
1. Create a project on supabase.com and open the **SQL Editor**.
2. Paste the full contents of [`SETUP_NEW_DATABASE.sql`](./SETUP_NEW_DATABASE.sql) and click **Run**. This one file creates all tables, indexes, row-level security policies, both search functions, the three storage buckets (`case-files`, `site-photos`, `field-photos`), and their storage policies. The last query shows `tables_created = 14`, `functions_created = 2`, and `buckets_created = 3`. If you ran an earlier copy of this script (768-dimension embeddings), run the new script again: it clears old `document_sections` rows and changes the embedding column to 1024 dimensions. Upload your documents again after that.
3. Do **not** run the other `*.sql` files on a new database. They are old patch files for earlier database versions. `MIGRATE_AUDIT_LOGS.sql` is only for a database created before the `audit_logs` rename.
4. Open **Authentication → URL Configuration**. Set the Site URL, then add a redirect URL for each app you run: `http://localhost:<port>/auth/callback` (ports 3001–3010, plus 3000 for Spectre Intel and the template) and the same URLs for your tunnel domain.
5. Keep the Email provider enabled. The apps log in with email magic links.

### 2. Environment Setup (fill once)
All apps share the same values. You fill one file, and a script writes the env file for each app.
1. Copy the template: `cp solution-factory/.env.example solution-factory/.env`
2. Fill `solution-factory/.env`:
   - Required: `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` (Supabase → Project Settings → API Keys: **Publishable key** goes in `SUPABASE_ANON_KEY`, **Secret key** goes in `SUPABASE_SERVICE_ROLE_KEY`; older projects call them `anon` and `service_role`) and `ZHIPUAI_API_KEY` from the [ZhipuAI open platform](https://open.bigmodel.cn/) (API Keys page). All AI calls use ZhipuAI.
   - Optional: `ZHIPUAI_MODEL` (default `glm-4.6v-flash`), the Stripe keys `STRIPE_SECRET_KEY`, `NEXT_PUBLIC_STRIPE_PRICE_ID`, `STRIPE_WEBHOOK_SECRET` (Pro upgrades in 7 apps), and `NEXT_PUBLIC_MAPBOX_TOKEN` (logistics map).
   - Keep `ANALYTIC_SERVICE_URL=http://localhost:8000/api/v1/analyze` and `GENKIT_SERVER_URL=http://localhost:3101` unless you use other ports or a tunnel.
3. Run `cd solution-factory && ./setup-env.sh`. It writes 14 files:
   - `.env.local` in each of the 12 Next.js apps (Supabase values plus only the extra values that app reads in its code)
   - `apps/genkit-server/.env`
   - `services/analytic-service/.env`
4. Run `./setup-env.sh --check` to check that every env file matches `.env`. It fails if a key is missing or a file is out of date; run `./setup-env.sh` to refresh the files. `.env` and `.env.local` are ignored by git.

Every Next.js app gets the four Supabase values (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`). The script adds these extra values:
| App or file | Extra values |
| --- | --- |
| `code-reviewer`, `grant-assistant`, `legal-summarizer` | `ZHIPUAI_API_KEY`, `ZHIPUAI_MODEL`, `ZHIPUAI_API_BASE`, `ANALYTIC_SERVICE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, Stripe keys |
| `cold-email-generator`, `real-estate-generator`, `spectre-intel-app` | `ANALYTIC_SERVICE_URL`, `GENKIT_SERVER_URL`, `SUPABASE_SERVICE_ROLE_KEY`, Stripe keys |
| `foundry-x` | `ANALYTIC_SERVICE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, Stripe keys |
| `foundry-console` | `ANALYTIC_SERVICE_URL` |
| `logistics-optimizer` | `NEXT_PUBLIC_MAPBOX_TOKEN` |
| `construction-report`, `field-service-report`, `template-base` | none |
| `apps/genkit-server/.env` | `ZHIPUAI_API_KEY`, `ZHIPUAI_MODEL`, `ZHIPUAI_API_BASE`, `ANALYTIC_SERVICE_URL` |
| `services/analytic-service/.env` | `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `ZHIPUAI_API_KEY`, `ZHIPUAI_API_BASE`, `EMBEDDING_MODEL`, `EMBEDDING_DIMENSIONS`, model names |

Root helper scripts (`agent_manifest.py`, `full_scale_monetization_test.py`, and others) have old hardcoded user and case IDs. Replace them with a real user ID and case ID from the new project before you run those scripts.

### 3. Installation
Use Node.js 20.19 or newer. The Genkit CLI requires it.

From the `solution-factory` directory:
```bash
pnpm install
```
Then install the Python service dependencies:
```bash
cd services/analytic-service
python3 -m venv venv
source venv/bin/activate
pip install -r requirements.txt
playwright install chromium
```

### 4. Running Locally
The full stack (analytic service, Genkit flows, and the web apps) starts with `./foundry.sh` from the repo root. To start one app alone (e.g., Foundry X):
```bash
cd solution-factory
pnpm --filter foundry-x dev
```

### 5. Testing Payments
To test the "Pro" upgrade flow locally, fill the three Stripe values in `solution-factory/.env` and run `./setup-env.sh` again. Install the [Stripe CLI](https://docs.stripe.com/stripe-cli), then start the listener for the app you test on that app's port:
```bash
stripe listen --forward-to localhost:<port>/api/webhooks/stripe
```
Copy the `whsec_...` value from the listener output into `STRIPE_WEBHOOK_SECRET` in `solution-factory/.env`. Ports: `spectre-intel-app` 3000, `foundry-x` 3001, `legal-summarizer` 3002, `grant-assistant` 3003, `code-reviewer` 3004, `real-estate-generator` 3005, `cold-email-generator` 3006. One `NEXT_PUBLIC_STRIPE_PRICE_ID` price ID is shared by these 7 apps.

---

## 🧠 Critical Technical Knowledge

- **Async APIs**: In Next.js 15+, `cookies()`, `headers()`, and `searchParams` are Promises. You **must** use `await` before accessing their properties.
- **Workspace Linking**: Apps use absolute relative paths (e.g., `../../../../packages/payments`) to import shared utilities to ensure compatibility with Turbopack.
- **Supabase RLS**: Users have `SELECT` and `INSERT` permissions on their own data. Subscription status is checked on the server side during every generation request.
- **Genkit flow calls**: The Genkit server on port 3101 exposes the Genkit Reflection API. Call a flow with `POST /api/runAction` and body `{ "key": "/flow/<flowName>", "input": { ... } }`; the reply is `{ "result": ... }`. The three generator apps do this through their `src/lib/genkit.ts` helper, using `GENKIT_SERVER_URL` as the base URL. Do not call `POST /<flowName>`; that route does not exist.

---

## 🗺️ Roadmap
- [x] **Phase 1**: The Generator Template (Complete).
- [x] **Phase 1.5**: The Voice Lab & Bulk Mode (Complete).
- [ ] **Phase 2**: The Analyzer Template (RAG-based tools for Legal/Finance).
- [ ] **Phase 3**: Unified Hub & Landing Page.
