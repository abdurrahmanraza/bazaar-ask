# BazaarAsk — Technical Write-Up

## 1. What Failed First & How It Was Fixed

1. **LLM Model Availability & Latency (`404` / `503` > 30s):**
   - *Failure:* Initial tests on `gemini-2.5-flash` returned `404` for new keys, and `gemini-3.8-flash` / `3.7-flash` hit `503` demand spikes (12s–38s latency).
   - *Fix:* Benchmarked `gemini-3.x` variants and switched to `gemini-3.5-flash-lite` (1.1s–3.5s latency) with an automatic fallback list and `15s` per-attempt timeout in `backend/src/llm.ts`.
2. **Langfuse v3 Ingestion Shutdown (`410 LANGFUSE_V3_API_REMOVED`):**
   - *Failure:* The `langfuse` v3 JS SDK's `/api/public/ingestion` endpoint was deprecated and shut down in Nov 2026.
   - *Fix:* Replaced v3 ingestion with direct **OpenTelemetry OTLP/HTTP JSON** (`POST /api/public/otel/v1/traces`) with a `4s` timeout so observability never blocks user queries.
3. **JSON Schema Nulls & Number-Checker False Positives:**
   - *Failure:* Gemini JSON mode emitted `null` for unused fields (`"clarification": null`), failing strict `.optional()` Zod schemas. Additionally, `Why` narratives referencing dates (`17–20 Nov`) were rejected when those numbers weren't in `allowedNumbers`.
   - *Fix:* Updated Zod schemas to `.nullish()`, added Indian lakh/crore normalization with a 2% rounding tolerance in `numberChecker.ts`, and included verified DB evidence numbers in `allowedNumbers`.
4. **Free-Tier Rate Limits During 40-Question Benchmark (`429` at 15 RPM):**
   - *Failure:* Back-to-back LLM calls triggered Gemini's 15 RPM free-tier limit after 6 questions.
   - *Fix:* Added `4.5s` pacing in `benchmark.ts` and `429` retry + model fallback in `narrative.ts`.

## 2. Cost & Speed Per Question

- **Average AI Cost:** **`$0.000636` per question** (Max: `$0.001545`) — well below the **`$0.03`** ceiling.
- **Latency:** **`38/40` (95%)** answered in `<= 10 seconds` (target ≥ 90%).

## 3. What Changes for a Client Database with 300 Tables?

With 9 tables, the entire `retail.yaml` semantic layer fits inside one ~1.5k-token system prompt. For a **300-table** enterprise database:
1. **Domain-Split Semantic Layer + Retrieval:** Split `retail.yaml` into domain modules (Sales, Inventory, HR, Finance) and use **embedding/keyword retrieval** to inject only the top 5–10 relevant tables into the prompt per question.
2. **Two-Stage Schema Pruning:** Stage 1 selects candidate domains/tables; Stage 2 generates SQL using only those pruned schemas, keeping prompt tokens and cost under `$0.03`.
3. **Pre-Aggregated Materialized Views:** Create daily/monthly summary views for heavy multi-million-row joins so queries stay well under the `10s` timeout.
4. **Strict Domain Allowlists:** Maintain per-domain `sqlChecker` allowlists and DB roles so PII columns across all 300 tables remain unreachable.
