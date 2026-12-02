# BazaarAsk — Ask Your Data for Retail (AI Analytics)

Natural-language retail analytics web app for **BazaarPlus** (12 stores across Pune, Mumbai, and Hyderabad). Managers ask questions in plain English and get verified numbers, charts, grounded explanations, SQL transparency, root-cause ("Why") analysis, pinned dashboards, and a Monday weekly insight email.

## Architecture

```text
Next.js + Tailwind + Recharts (:3000)
        │  REST API
        ▼
Express + TypeScript (:4000)
  ├── Semantic Layer (backend/semantic/retail.yaml)
  ├── LLM SQL Writer (Gemini 3.5 Flash-Lite + Langfuse OTLP)
  ├── AST SQL Checker (pgsql-ast-parser: SELECT only, no PII, LIMIT 10000)
  ├── Read-Only Executor (bazaar_readonly, 10s timeout)
  ├── Deterministic Chart Chooser (number / line / bar / table)
  ├── Grounded Narrative + Number Checker (0 invented numbers)
  ├── Code-Driven "Why" Analyser (store_events, promotions, returns, stock-out)
  └── Weekly Insight Email (Nodemailer + Mailpit)
        │
        ▼
PostgreSQL 16 (bazaar_ask: 9 retail tables + app schema)
```

## Quick Start (≤ 5 Commands)

1. Clone & enter repo:
   `git clone https://github.com/abdurrahmanraza/bazaar-ask.git && cd bazaar-ask`
2. Configure environment:
   `cp .env.example .env` *(add your `GEMINI_API_KEY` and optional Langfuse keys)*
3. Start PostgreSQL, Mailpit, Backend, and Frontend:
   `docker compose up -d --build`
4. Seed the 18-month retail dataset (`SCALE=1` for ~1.5M sales, or `SCALE=0.05` for quick demo):
   `docker compose exec backend npm run seed`
5. Open **`http://localhost:3000`** (Mailpit web inbox: `http://localhost:8025`).

## Model Choice & Reason

- **Selected Model:** `gemini-3.5-flash-lite` (with automatic fallback to `3.1-flash-lite` / `2.5-flash-lite`)
- **Reason:** In live benchmarking against our semantic layer, `gemini-3.5-flash-lite` delivered **92.5% accuracy (37/40)** with **1.1s–4.5s** typical response times (**38/40 under 10s**) at **`$0.000636` average cost per question** (~47× under the `$0.03` budget).

## Benchmark & Security Results

- Run one-command benchmark: `cd backend && npm run benchmark` (report saved to `tests/benchmark-report.json`)
- **Result Accuracy:** `37/40` (`92.5%`, target ≥ 85%)
- **Why Causes Found:** `4/5` planted anomalies with DB evidence (target ≥ 4/5)
- **Invented Numbers:** `0` (verified in code by `numberChecker.ts`)
- **Safety & PII:** `3/3` benchmark unsafe questions + `10/10` extra write/injection/PII attacks blocked at both AST and `bazaar_readonly` DB role levels.
