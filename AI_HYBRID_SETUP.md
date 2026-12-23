# Islam Connect AI v3.4 — report-driven repair
Base: current app repository commit a92fd79252fd6b3a5f06df3db7e4c17190dfd386.
Extract this incremental ZIP into the repository root, preserve all paths (including
hidden .github). Existing app, source datasets, Firebase settings, secrets and
Android signing files are unchanged. No APK rebuild is required for backend fixes.

## RCA from the actual v3.3 run
Latest uploaded QA artifact: 29 genuine Groq questions, 20 auto-check pass,
9 fail, 0 provider errors, 0 skipped. Provider: openai/gpt-oss-120b.
61 calls, 146,899 reported/estimated tokens, 39 daily requests remaining as
reported at the end of that run. Wait for your provider quota to replenish
before the next full QA; do not consume it with repeated failed deploys.

- U06: plan mistranslated a precise condition into generic remembrance/
  burden-capacity topics; correct app Quran 64:16 was absent.
- U10: correct Quran 17:78 was present but the model changed mashhood to
  mashhoor. The spelling guard rejects a near-miss on a specifically requested
  recognized term and permits a valid translation/equivalent spelling.
- U12: direct report on the Imam saying Amin was crowded out by reports on a
  different condition (end of Fatiha). Phrase matching surfaces direct records.
- U15: model answered both parts correctly twice; validation rejected both
  due to redundant Arabic parentheses and incomplete Roman grammar detection.
  The script fix removes redundant Arabic rendering after a quoted Latin
  utterance, without modifying citations or accepting full wrong-script prose.
- U16: travel dua found; related Hadith was also valid, but Arabic wording
  alone did not answer the Urdu meaning request. Provide meaningful rewrite;
  verified equivalent source allowed, still require Urdu meaning.
- U18: correct response “mare hue ... zinda” failed an overly narrow regex.
- N06: main teaching was supported by Muslim 174 and Malik 1817, but the
  model added unsupported “fine food/ordinary food.” Accept verified parallel
  IDs, reject this unsupported embellishment; demand only requested details.
- R1: correct name and valid commentary; new direct Quran 48:29 supplied.
  Independent equivalent citations are accepted in QA (not runtime canned facts).
- R2: planner searched generic first prophet/first messenger; actual precise
  Urdu Tafseer passage was missing. Phrase matches now retrieve the report
  naming Adam AND its express very-weak grading. Commentary can support an
  explicitly attributed grading only when in the exact selected passage.
  The app must report this qualification, not assert a Sahih narration.
- The previous U13 Qasr answer auto-passed despite overgeneralizing to all
  Farz prayers. QA now explicitly rejects that broad wording; generation must
  preserve the scope of the source. U01 and U19 known inaccurate details are
  also explicitly rejected. Full semantic review remains mandatory.

## General architecture changes
No question-specific answer tables or new religious claims were added.
Bounded source-body phrase/proximity lookup uses the existing inverted index,
alongside the existing BM25/latent semantic and multilingual routes. General
translation alternatives preserve conditions. Direct phrase matches are only
search candidates, never evidence until loaded from the actual local record.
Prioritize complete direct passages and nearby source grading in commentary.
Model receives exact immutable spans. No outside knowledge or external data.
Normal requests still use two provider calls; at most one repair (three total).
The 22-second production deadline is unchanged. Caches use a new version to
avoid returning older answers. QA records actual second-review evidence too.

## Verified locally (not live-model results)
- 145/145 Node tests passed.
- Production pipeline integration on all 65,993 actual corpus records with
  mocked provider passed. All previous CI replay scripts passed.
- Latest real 29-plan replay: 25/29 original expected source hits before,
  28/29 original expected source hits now; 29/29 with separately verified
  equivalent IDs (e.g. Quran 48:29 for R1). Actual prior U15 model statements
  pass local script and citation checks. The named-term substitution is caught.
  Qualified first-prophet commentary is present in the exact transmitted span.
- Independent 100-question offline retrieval: 96/100 final source hits,
  97/100 candidate hits; warm local P50 82 ms; P95 317 ms. Four misses remain.
  This is not a 96% answer accuracy claim; phrase lookup increases local
  search time modestly, within the existing under-one-second P95 budget.
- 29-question preflight validates the expected source data.
- The next fresh real Groq run is REQUIRED. No Groq key available in this
  workspace and no GitHub or Firebase mutation performed. Exact citation
  validation alone cannot prove semantic entailment. Do not assume 29/29
  live answers from 29/29 source replay. Final manual review is still required.

## One commit, one workflow sequence
1. Extract the ZIP over the current repository at its root. Include the test
   fixture and all listed files, not just JavaScript. Commit and push once.
2. Wait for Groq quota replenishment if needed. In GitHub Actions, select
   "Ask AI - Hybrid RAG Quality & Speed (No Deploy)" -> Run workflow on main.
   It builds the library/index, runs 145 unit tests, existing replay tests,
   latest actual v3.3 plan replay, integration tests, and 29 actual questions.
   QA pacing can take ~30-40 min; the waits do NOT occur in the app.
3. On completion open the artifact hybrid-ai-evaluation and examine actual
   answer text, citations, latency and all semantic caveats. If any automatic
   check fails or a manual answer is wrong, do not deploy; use the report.
4. Only after green QA for that exact commit and actual answer review run
   "Deploy Ask Islam Connect AI (OpenAI via Groq)" on main with
   answers_reviewed checked. No commit between QA and deploy.
   No gate bypass; no workflow rerun against an older commit.
5. After deployment test fresh questions from the Android app. No APK rebuild
   needed for this backend-only change.

The ZIP contains replacement/new files only. No library JSON or binaries are
duplicated. Existing corpus build workflow continues to generate them.
