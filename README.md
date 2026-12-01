# BazaarAsk — Ask Your Data for Retail (AI Analytics)

Natural-language retail analytics web app for **BazaarPlus** (12 stores across Pune, Mumbai, and Hyderabad).

## Stack
- **Frontend:** Next.js + TypeScript + Tailwind CSS (`http://localhost:3000`)
- **Backend:** Express + TypeScript (`http://localhost:4000`)
- **Database:** PostgreSQL 16 (`bazaar_ask`)
- **Observability & Email:** Langfuse + Mailpit

## Quick Start (Development)
1. Copy `.env.example` to `.env` and fill in your Postgres password, LLM API key, and Langfuse keys.
2. Create the `bazaar_ask` database in PostgreSQL 16.
3. Run backend: `cd backend && npm run dev`
4. Run frontend: `cd frontend && npm run dev`
5. Open `http://localhost:3000` — you should see **Backend connected**.
