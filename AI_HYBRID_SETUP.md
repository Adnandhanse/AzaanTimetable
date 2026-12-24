# Islam Connect AI v3.6 — direct-evidence grounding repair

Incremental update against v3.5 (uploaded QA run 51297696269,
commit e2c25291a1894d2624b8b64a96e23442ca6f0294). Extract into the
repository root; keep hidden .github paths and all new fixtures.
No Android/APK, source dataset, Firebase rules or API-key changes.

## Exact RCA from the uploaded artifact
- U01: the Groq planner understood the question and proposed actual
  spoken phrases, but its searches wrapped those phrases in instructions.
  Generic retrieval placed Muslim 862 first. The final wire did not
  include Bukhari 789 or Ibn Majah 878, but other records with correct
  spoken wording were present. The model nevertheless inferred a spoken
  takbir from a description of repeated actions. Literal quote integrity
  was not sufficient to prove the claim.
- v3.6 separates quoted phrase hypotheses from enclosing search text,
  searches actual corpus passages, and reserves top slots for wording
  near the requested situation. Duplicate hints are deduplicated.
  The exact prior plan now ranks Ibn Majah 878 first. A narrow generic
  guard rejects ambiguous repeated-action-only support if direct spoken
  evidence exists, causing one bounded repair. The planner's hypotheses
  are never forced as the answer; sources still must support the claim.
- U04: the answer cited Quran 72:26, 18:26 and 49:18. These are present
  in the actual database and support the answer. The overly narrow
  expected-source assertion now permits those valid alternatives.
- The previous cached answer version is invalidated for future requests.
- U05: the provider returned HTTP 429 rate_limit_exceeded. There were
  still nine daily requests reported, so remaining requests alone
  cannot identify the exhausted threshold. Parsed reset/remaining/retry
  header values are now recorded in the QA report. No quotas are bypassed.

## Validation
- The four actual completed v3.5 cases were replayed with their exact
  prior plans. The actual incorrect U01 raw response is rejected both
  against its original and current evidence. A controlled synthetic
  correction was accepted through the production repair path.
- U04's actual references pass the corrected citation assertion.
- 154 Node tests pass, offline 100-question source retrieval remains
  96/100, and previous v3.3 plan replay remains 29/29 accepted sources
  (28/29 original exact expected sets). Production integration check
  uses mocked provider; it is NOT a newly generated live answer result.
- Fresh Groq end-to-end accuracy and latency after the modification
  are not yet measured. No change claims perfect answer accuracy.

## How to run
1. Copy the patch files, commit together, push once.
2. After Groq quota replenishes, open Actions → Ask AI - Hybrid RAG
   Quality & Speed (No Deploy).
3. Run workflow on the new v3.6 commit with resume_run_id blank and
   max_questions 5. The older v3.5 report cannot be resumed across commits.
4. Review all actual generated answers in hybrid-ai-evaluation /
   live-question-results.json. Partial batches deliberately exit nonzero.
   If a genuine content failure occurs, inspect the detailed artifact;
   do not rerun it to replace the failed answer.
5. For pending questions only, dispatch a new workflow on the same
   commit with the last completed run's numeric id in resume_run_id and
   max_questions 5. If rate-limited, wait for provider quota to replenish.
6. Once all 29 have passed actual answer checks and manual review, run
   Deploy Ask Islam Connect AI on the same commit with answers_reviewed
   checked. The deployment requirement is unchanged. No APK rebuild
   is necessary for these backend changes.
