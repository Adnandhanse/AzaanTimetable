# Islam Connect AI — v3.3 source-grounding and actual-plan repair
Incremental patch based on main commit cc70d83c3988407194ecb9d2ed5a84a9ca83628b.
Extract all included paths at repository root, including hidden .github and
the new files below functions-ask/test/fixtures. Do not replace the repo.

## Real run diagnosis
GitHub run 50992413816, artifact hybrid-ai-evaluation, completed all 29:
12 AUTO_CHECK_PASS, 17 FAIL, zero provider errors, zero skipped.
59 provider calls and 141,871 reported/estimated QA tokens; provider header
showed 16 daily requests remaining at end. Do not immediately rerun a full
29-question suite on that remaining allowance. Wait for quota replenishment.
The approximately 30 minute wall time was deliberate QA pacing; individual
active processing times in the report were mostly 2–4 seconds. QA pacing
does not delay live app answers.

Real failures:
- U02/U05/U10/U16: wrong or missing evidence, including an incorrect
  search paraphrase for mashhood. U02/U08 planner had HTTP 400 JSON validation.
- U08/U15/U19/N01/N02/R1: relevant evidence/answers rejected after the model
  retyped source quotes incorrectly, used ellipses, or added an invalid
  second statement. This was an all-or-nothing validation failure.
- U01/R3: verified alternate source passages had correct content but were
  not accepted by fixed-reference QA assertions. N05's natural "gusse"
  inflection was not in the answer regex. U12's original 4475 passage is
  about a different recitation condition and is NOT treated as equivalent.
- R2: correct commentary record was not found and earlier source clipping
  could omit the relevant passage/explicit warning about weak narration.
  Do not assert the narration is Sahih.

## Changes
- General lexical variants across Roman, Hindi, Urdu and English, not new
  FAQ questions/canned answers. Independent multilingual search, explicit
  source restrictions, transliteration variants in model search phrases,
  and collection-specific candidates for dua/Urdu-only commentary.
- Preserve local source-specific phrase when shrinking evidence; do not
  re-center an Urdu-only extract around global English plan terms.
- Server-owned immutable numbered spans. The model selects source ID and
  span number instead of rewriting a quotation. Every displayed quote is
  checked as exact original app text and part of the supplied evidence.
  Unsupported IDs and spans remain rejected. Selecting a real span is not
  proof of semantic entailment; real answers still need review.
- Bounded retry for invalid model output even if new source retrieval is
  unnecessary. Exact references stay exact. Normal requests use two
  calls, at most three, exact requests use one or two. Existing 22-second
  production deadline, provider reservation and QA pacing retained.
- Plain JSON requests remove provider JSON-mode rejection from the request
  path; full schema validation still occurs locally. A model can still
  emit invalid JSON; one bounded correction is allowed.
- Only verified equivalent source IDs and one correct language inflection
  added to QA, not production. Original replay fixture remains unchanged
  for an apples-to-apples source retrieval metric. The weak report in R2
  requires an explicit caution. No relaxation of deployment approval.

## Verification
140/140 Node tests pass; full corpus mocked-provider integration passes;
29-case preflight confirms expected data exists. The actual v3.2 provider
plans replayed against the original expected references improved from
20/29 to 25/29 source hits; the R2 regression checks the exact Urdu source
span contains both the relevant claim and explicit very-weak grading.
100-question offline retrieval uses independent human reformulations and
is not a live answer test. No new Groq API calls executed locally; the
secret is held by GitHub. No guarantee of 29/29 live accuracy or latency.

## Run on a new commit
1. Copy all changed/new files into existing repo with exact relative paths.
   Commit/push only the patch files; do not commit generated indexes,
   answer reports, or secrets.
2. After the provider daily allowance replenishes, run GitHub Actions:
   Ask AI - Hybrid RAG Quality & Speed (No Deploy) on that commit.
3. Review actual answers, exact source quotes, errors and latency in
   hybrid-ai-evaluation. Do not interpret replay or offline retrieval
   counts as final answer quality. Do not bypass the deploy gate.
4. Only after a successful complete live run and actual answer review,
   run Deploy Ask Islam Connect AI on the same commit, checking
   answers_reviewed.
No APK change or rebuild needed for this backend-only patch. No live
Firebase changes, external religious dataset, signing or website changes.
