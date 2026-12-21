# Ask Islam Connect — consolidated Hybrid RAG update

## Install (only changed/new files)
Extract the ZIP into the root of the existing AzaanTimetable repository. Preserve
paths, including the hidden .github directory, and replace the matching files.
Do not replace the whole repository. This update does not change your app's
Quran, Hadith, Tafsir, Seerah or Dua JSON files or your Firebase security rules.
Keep the existing ASK_GROQ_API_KEY and FIREBASE_DEPLOY_CREDENTIALS GitHub secrets.
Do not paste keys into the repo.

1. Commit and push the changed/new files to main.
2. Open GitHub Actions > **Ask AI - Hybrid RAG Quality & Speed (No Deploy)**.
   Run it on main. It builds the corpus and compact index automatically.
3. Check the artifact **hybrid-ai-evaluation**, specifically
   live-question-results.json. It contains the question, model search plan,
   evidence actually passed to the model, reviewed answer, references and latency.
   Check the actual meaning, completeness and cited passages; automatic pattern
   and reference assertions alone are not a religious accuracy check.
4. Only when the evaluation passes AND the answers have been reviewed, run
   **Deploy Ask Islam Connect AI (OpenAI via Groq)** on the SAME commit.
   Check answers_reviewed. A successful same-commit evaluation is mandatory.
   If QA fails, do not deploy or mark it reviewed; share the run/report for RCA.
5. Try fresh questions in the app. Existing compatible protocol-2 Groq-enabled
   APK can use this backend without rebuilding. If needed, use the existing
   session-specific /debug-id and /rca-fresh tools with the optional rca_uid deploy
   input (two-hour authorization).

## What actually changed
- All 65,993 app-owned passages are searchable via BM25 and a compact
  corpus-trained 80-dimensional latent semantic (LSA) index. No paid embeddings,
  external religious database or web search. This is local statistical semantic
  retrieval, not a separate pretrained neural embedding model.
- Normalize common Roman Hindi/Urdu spelling variations, use original wording,
  multilingual intent reformulation and query facets, and rank source relevance.
  Exact explicit references are looked up directly. General questions no longer
  route through the reviewed FAQ lookup; direct metadata counts remain.
- Plan, retrieve, generate, independently review. If evidence is weak, generate
  alternative search keywords and retrieve again inside the existing review
  budget. Only exact supplied source IDs and database-backed quotes may be used.
  A missing source yields a qualified/limited answer instead of an invention.
- 3 provider calls maximum per general answer; 2 for exact source lookup.
  Index is built in CI and reused in memory. Planner overlaps cold corpus loading;
  bounded evidence input and a 22-second backend request budget. Actual LLM
  and network latency is not the same as local search speed.
- Existing Groq openai/gpt-oss-120b model, user daily limit 5, project provider
  call budget 90. No extra provider or paid embedding call. Groq free-tier quotas
  and availability can change; normal Firebase hosting/compute charges may apply.
- Versioned cache prevents serving old cached answers from earlier releases.
- Production requests do not use the test questions, expected answer patterns or
  reference IDs from the test fixtures.

## Local validation before delivery
- Corpus: 65,993 records; 190,230 terms; 80-dimensional index (~17 MB compressed).
- 131 Node unit/contract tests passed.
- 100-question offline benchmark: raw expected-source hits 34/100; hybrid
  candidate hits 99/100; final evidence hits 94/100. Search p50 65 ms; p95 167 ms
  on the local warm corpus. Cold corpus load 4.56s; index load 0.65s.
  This benchmark uses test-authored reformulations, not actual live model plans,
  and was used to tune generic retrieval. It is not proof of answer accuracy.
- Replay of 20 OLD real-provider plans: 10/20 expected exact-source hits.
  This exposes old planner misinterpretations; the new planner and dynamic repair
  still need live validation.
- Actual corpus integration with deliberately mocked provider: pass, including
  correction of an incorrect draft, dynamic repair, and invented reference
  rejection. Preflight: all expected source references for 23 live QA items exist.
- A new live test uses 20 different unseen questions plus 3 reported regressions.
  It calls the real Groq API, captures actual outputs, and fails on unmet checks.
  It was NOT run live here: the deployed repository's provider key is not
  available locally. Do not interpret the local checks as 23 successful live
  answers. Free-tier pacing means the full QA workflow can take several minutes.

All indexing artifacts are automatically generated on CI. Do not add generated
corpus/index binaries manually. Nothing is deployed by this ZIP alone.
