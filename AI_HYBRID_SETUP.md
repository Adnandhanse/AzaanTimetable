# Islam Connect AI — v3.2 quota-aware hybrid patch
Incremental changes for GitHub main revision 0df05b4568a9bdf8e96829e70c8e3d01f9c70707.
Keep exact folder paths including .github; do not replace the entire repo.

## Observed real test failure
GitHub Actions run 50968128828: 29 cases, 3 auto checks passed, 5 answer
checks failed, 5 HTTP 429 failures in islam_grounding_review, 16 not run.
For U01 the planner consumed 1,659 and the draft 3,667 tokens before the
third call was rejected. The earlier QA delay ran BETWEEN questions only.
The provider model's free tier has account/organization rate limits.
See https://console.groq.com/docs/rate-limits (actual account limits may differ).
Some answer failures are independent of quota: bad or missing evidence
(e.g. U05), schema/length problems in planning, or invalid supporting
quotes (e.g. U02/U07). U08 may have a valid alternate citation and needs
manual evaluation rather than changing the expected answers to force a pass.

## Changes
- Normal questions use dynamic query planning and one grounded answer/review,
  instead of plan + draft + review. Exact references use one review.
  An incomplete/invalid answer can request alternate search phrases and one
  bounded repair review. Never return an unverified draft. No fixed question
  mappings or external religious evidence added.
- Compact planner schema, precise source-language queries, short literal
  supporting excerpts, maximum two concise statements, smaller evidence budget.
  Existing validation, language checks and source verification remain.
- QA rate pacing before EVERY provider request using a rolling minute ledger,
  conservative token estimation and actual observed usage, provider quota
  headers, limited retry after HTTP 429, with bounded daily usage. Long or
  exhausted quotas still stop the run and are not reported as passes.
  Deliberate QA waits do not count as active processing milliseconds; the
  report separately records wall-clock and pacing time. No such long wait
  is added to the mobile request path. Concurrent users sharing the same
  provider organization can still encounter rate limits.
- Maximum 3 production calls (usually 2), prior 22-second deadline retained,
  cache version bumped; conservative user quota reservation unchanged.
- Deployment gate remains exactly as before. No API key, database, UI, APK,
  website, Firebase rules or dataset changes.

## Verification
137/137 local Node tests passed (including QA pacing and retry tests).
Actual full-corpus integration with mocked provider passed.
100-question offline retrieval benchmark: 65,993 existing records,
95/100 expected-source hits in packed evidence using human-written
reformulations, 97/100 candidate hits, warm search p95 189ms on test host.
Previous evidence budget had 96/100 expected-source hits; reduced context
trades one offline hit for fewer tokens. These are retrieval metrics, NOT
final answer accuracy or deployed response time. Preflight confirms 29/29
QA cases have existing expected sources. No real new Groq calls were made
locally because the API secret is held by GitHub Actions. 29-case live answer
success, real latency and actual quota behavior still need verification.

## Run
1. Extract this ZIP into the existing repo root, overwriting only the
   included files. Include hidden .github path and both scripts/tests when
   committing all files. Do not commit generated JSON reports or API keys.
2. Push to main; run GitHub Actions -> Ask AI - Hybrid RAG Quality & Speed
   (No Deploy) on that new commit. Avoid concurrent live evaluations using
   the same Groq organization. The run deliberately pauses between provider
   calls and may take tens of minutes; monitor QA_RATE_PACING log events.
   If daily limits are exhausted, wait for quota reset and rerun.
3. Download hybrid-ai-evaluation artifact; review the actual answers,
   citations, failure reasons, active latency and wall latency.
   AUTO_CHECK_PASS is an automated check, not human theological review.
4. Only if live QA succeeds AND the answers are manually reviewed, run
   Deploy Ask Islam Connect AI on the same commit with answers_reviewed
   enabled. Do not rerun the old failed commit or bypass the gate.
