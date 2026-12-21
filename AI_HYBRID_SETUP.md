# Islam Connect AI — evidence pipeline v3.1
Patch for the existing Hybrid RAG update (main commit ea110255b26c3505ff0b00d2ee11c8c295321754).
Replace only the files in this ZIP, keeping folder paths including .github.
No Islamic book dataset, APK, website, Firestore rules or API secret changes.

## Actual failed-run RCA
GitHub Actions run 50786783417, 23 real Groq questions:
8 automatic passes, 9 failed checks, 6 errors. Automatic passes are not
necessarily religiously accurate. U10 altered mashhood to mashhoor; U11
gave an incorrect count. Old model replies had warm latency ~1.2–2.5 s.
Three ERROR rows had disallowed inline source-reference output flags (U02,
U13, U19); malformed/double-escaped JSON was also observed in actual
provider responses. U04 and U17 returned HTTP 400 json_validate_failed.
U18 hit HTTP 429 after an earlier 400. R3 had wrong language, wrong passage
and wrong chronology. Several other initial passages did not answer the
question. The earlier offline 94/100 retrieval result used human-written
reformulations and did not measure real model accuracy.

## Changes
- Generic source-aware query cleanup, reduced generic term noise, improved
  lexical weighting, collection diversity, reusable local index. 65,993
  existing app passages; no external religious corpus.
- Model produces possible passage wording / source locators dynamically as
  SEARCH HINTS, not as facts. The actual database must contain the candidate;
  only retrieved source text is supplied to answer stages. No new prepared
  answers or question-to-reference mapping in production.
- Existing Groq GPT-OSS-120B, medium reasoning for planning, evidence coverage
  and independent review. The first draft is not supplied to the final model,
  so a bad draft cannot anchor it. A weak draft triggers alternate retrieval;
  final result requires precise model-selected supporting quotes confirmed
  against both the shown excerpt and original app text. This is evidence
  validation, not a guarantee that the model interprets theological meaning
  correctly. For insufficient evidence the app still gives a limited answer.
- Groq JSON object mode with explicit complete schema and strict local
  field validation, limited repair of observed double-escaped quote syntax.
  No fabricated/truncated fields accepted, no blind retry or unreviewed draft.
  Known matched inline Quran references may be rendered by the server rather
  than triggering parsing error. Unknown inline citations are still rejected.
  Roman language checks reject clearly English-only answers.
- Maximum 3 model calls, 22-second request budget, existing quota unchanged.
  More reasoning and wider evidence may cost extra tokens and latency; actual
  deployed latency must be measured. No claim of faster end-to-end answers.
- Cache release version changed to prevent using old answers.

## Validation
134/134 Node tests passed. Actual full-corpus mock integration passed,
including exact references, evidence repair, unsupported quote rejection
and valid/invalid source-hint handling. 100-question offline benchmark
with human translations: 96/100 final expected-source hits; 97/100
candidate hits; warm retrieval p95 271 ms. Old 23 real provider plan replay:
13/23 expected selected sources (no new hints in those captured old plans).
It remains a diagnostic, not a live success. Preflight: all references for
29 actual live questions exist. No new live Groq request executed locally;
the secret is in GitHub. The new planner/reviewer effectiveness and latency
are UNVERIFIED until real QA. 23 regression questions + six new questions
are tested without providing expected IDs/answer signals to the model.
The QA checks for observed wrong answers are stronger, not relaxed.

## Run
1. Extract this incremental patch to existing repo root, overwrite files;
   commit and push to main (do not commit generated index/corpus or secrets).
2. GitHub Actions -> Ask AI - Hybrid RAG Quality & Speed (No Deploy) -> Run.
   Free-tier pacing is intentional; the whole 29-question run may take
   tens of minutes. App answers do not use this QA pause.
3. Review hybrid-ai-evaluation artifact and live-question-results.json,
   specifically actual responses, quotations, error codes and latency;
   do not rely only on AUTO_CHECK_PASS.
4. Only on successful real QA AND manual answer review, run Deploy Ask
   Islam Connect AI (OpenAI via Groq) on the same commit and check
   answers_reviewed. Existing deployment gate remains in place.
   Do not deploy the failed revision or bypass the gate.
No new APK is needed if your existing app already uses the protocol-2 Groq
notice; backend-only update. No production Firebase changes were made here.

Reference provider documentation:
https://console.groq.com/docs/structured-outputs
https://console.groq.com/docs/api-reference
