# Islam Connect AI v3.5 — quality + resumable live QA

Incremental patch against v3.4. Copy all included files into the repository
root, retaining relative paths including hidden .github. Commit them together.
No keystore, Android files, Firebase rules, database assets or API keys change.
Backend-only update; APK rebuild is not required for these changes.

## Actual v3.4 run (uploaded log)
29 questions: 16 automated passes, 3 content/assertion failures, 1 Groq 429,
9 unrun. The 16 automated passes are not 16 independently verified correct
answers: U01 mistranslated praise as tasbeeh, and U05 returned English words.
U07 gave a narrower teaching (17:19, 21:94) rather than the general effort
passage (53:39–41). U08 cited valid forgiveness verses, including 64:14 and
4:149, which the narrow assertion missed. U13 found Nasai 1442 but presented
a narrator's description as direct divine speech; also its check incorrectly
required the literal word qasr. This patch improves multilingual retrieval,
source attribution and the checks. It does not supply fixed user answers.

The Groq 429 is separate from answer quality. A free API key is subject to
minute/day budgets; 29 two-stage questions can exceed the remaining quota.

## Run live QA in batches
1. Open Actions → Ask AI - Hybrid RAG Quality & Speed (No Deploy).
2. Run workflow on the branch containing the v3.5 commit. First batch:
   resume_run_id empty; max_questions 10 (or fewer if quota is low).
3. Once the run ends, open its artifact hybrid-ai-evaluation and inspect
   live-question-results.json (actual question, answer, citations, traces).
   A partial batch deliberately exits nonzero. NOT_RUN_BATCH_LIMIT is not a
   content failure and does not authorize deployment.
4. For another batch, use Run workflow again on exactly the same commit.
   Put the numeric ID of the preceding run from its GitHub Actions URL into
   resume_run_id. Set max_questions to 10. Do not use Re-run jobs and do not
   make another commit just to restart the test.
   If quota is exhausted, wait for the provider's quota to replenish.
   Resume preserves every prior PASS and FAIL, validates same commit, model,
   corpus and suite, and rechecks stored answer assertions. Only errors and
   unrun questions are eligible. Each checkpoint stores source run IDs.
5. Repeat on the same commit until all 29 questions have actual answers.
   A content FAIL is not retried by resume. Inspect evidence and fix the
   problem before a new commit and fresh evaluation. Earlier v3.4 reports
   cannot be resumed under v3.5.
6. ONLY after 29/29 automated passes and manual semantic/reference review,
   dispatch Deploy Ask Islam Connect AI on that same branch/commit with
   answers_reviewed checked. The existing deployment guard is unchanged.
   The artifact expires after 7 days; finish resumed testing within that
   window.

## Local verification
- 150/150 Node tests: pass (including resume integrity and quota reservation).
- 29/29 previous provider plan replays have an accepted source in packed
  evidence (28/29 original expected source sets; one verified alternative).
- Previously observed U07: direct effort verse independently retrieved in
  the first five evidence records even with a misleading broad plan.
- 100-question offline retrieval benchmark: 96/100 expected sources in
  final context; p50 80 ms, p95 354 ms for retrieval on this environment.
- Production wiring integration with mocked provider: pass.
- 29-case live preflight, no provider calls: pass.
- GitHub workflow YAML parsed locally.

These numbers are local tests/retrieval checks, not live answer scores.
A new real Groq run is required. The free provider's actual latency and
availability cannot be guaranteed. Pacing only affects QA, not users.
