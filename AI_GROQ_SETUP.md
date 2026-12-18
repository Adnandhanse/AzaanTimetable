# Islam Connect — OpenAI GPT-OSS 120B through Groq

This is a changed-files patch for the Android app repository. The RCA patch is
already present in the checked GitHub revision. No religious datasets were changed.

## Setup & deploy

1. In Groq Console create an API key using a **Free** plan organization:
   https://console.groq.com/keys
   Check the actual limits at https://console.groq.com/settings/limits .
   Keep the account on the Free plan; Firebase hosting, functions and Firestore
   are billed separately and may incur charges. Never paste keys in chat,
   frontend code, logs, a Git commit or a shell command.
2. Add GitHub Actions repository secret **ASK_GROQ_API_KEY**:
   https://github.com/Adnandhanse/AzaanTimetable/settings/secrets/actions/new
   Use the key as the secret value. Existing FIREBASE_DEPLOY_CREDENTIALS remain
   in use. Keep the existing Gemini secret for rollback; no calls to it occur
   in the new service.
3. Extract this ZIP into the *existing* AzaanTimetable repository root, preserving
   all relative paths. Commit and push the changed files. The workflow is
   manually triggered; merely pushing the patch does not deploy the AI service.
4. For your existing installed APK, get your own session ID by typing
   `/debug-id` in the currently deployed RCA-enabled app. If RCA was never
   deployed, build/install the updated APK instead, or obtain the UID using
   the reviewed previous RCA instructions. Do not grant trace access to someone
   else's UID.
5. In https://github.com/Adnandhanse/AzaanTimetable/actions select
   **Deploy Ask Islam Connect AI (OpenAI via Groq)**, Run workflow.
   Optional `rca_uid`: enter your own session UID for two-hour diagnostic
   authorization. Blank disables detailed tracing.
6. The workflow rebuilds the app-owned corpus, checks retrieval and unit tests,
   then performs an actual Groq JSON compatibility request and an actual
   two-stage grounded answer test (Quran 49:12). If any of these fail, it stops
   **before** switching the deployed backend. On success it provisions the
   secret in Firebase Secret Manager and deploys only the Ask AI function.
7. With the authorized existing APK try
   `/rca-fresh What does the Quran say about backbiting another person?`
   and `/rca-fresh Yusuf ko jail kyun jana pada?`. A reviewed basic answer
   may legitimately use no provider calls. See AI_RCA_SETUP.md for export.
   Avoid any personal data in diagnostic questions.
8. Build and release the updated Android APK/AAB. The screen now names Groq
   and asks for renewed consent. Coordinate deploy/build and update the public
   privacy policy to disclose Groq as a processor before general rollout.
   Old APKs can still display reviewed local answers, but ordinary new
   generated answers require the updated notice. The authorized RCA command
   is the deliberate tester-only exception. This avoids sending ordinary users'
   questions to a new provider on their previous Gemini-only consent.

## Behavior

- Provider and model fixed to Groq `openai/gpt-oss-120b`. No automatic Gemini,
  paid OpenAI API, web tools, or external browsing. No automatic provider retry.
- Model-assisted query planning and app-only evidence retrieval still run.
  Every generated source quote is verified against both the transmitted excerpt
  and original corpus; this is evidence verification, not a guarantee of the
  correctness of every model inference.
- Full corpus retrieval unchanged; shorter source excerpts and recent context
  are sent to Groq to reduce token use. Validation uses those exact excerpts.
  Difficult or multi-part questions may have less available context than before.
- Same 5 NEW generated answers per authenticated UID each day; max 90 reserved
  project provider calls per day (normally two per novel question). Reviewed
  direct answers and eligible cached results avoid provider calls.
  Groq's own free account limits (including token and minute limits) still
  apply. The 90-call cap leaves some space for CI smoke checks, but does not
  guarantee 45 answers each day. Current actual limits can differ by account.
  When Groq returns 429, report quota reached; do not retry or switch providers.
- Server-owned Firestore collections _askAiUsage and _askAiAnswerCache need
  Firestore rules denying all client writes (the previously shared permissive
  rules would allow tampering). No changes to broad Firestore rules are included
  in this patch; verify current rules before public rollout.
- Detailed RCA events contain exact serialized request and visible output,
  not private reasoning, API keys, headers or user identity. Authorized traces
  are retained in Cloud Logging according to the project's logging settings.

## Rollback

If live smoke checks fail, the deployed function was not changed. If production
testing later fails, use the known previous Gemini-only revision of the backend
and matching notice/version, or temporarily disable AI via ASK_AI_ENABLED=false
in the function environment. Do not silently reroute questions to a new provider
without disclosing it.

## Validation scope

Automated backend tests exercise request formatting, no retries, quota failure,
compaction, exact citation validation, both phases, privacy gating and RCA
redaction. No actual Groq credentials were used in local tests; the workflow
performs live checks. Flutter SDK is not installed in this workspace; Android
build and on-device UI need verification in your usual GitHub build workflow.
