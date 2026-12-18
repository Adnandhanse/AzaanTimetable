# Islam Connect AI — authorized RCA tracing

RCA tracing works with the Groq GPT-OSS backend. See AI_GROQ_SETUP.md for the provider migration, new Android privacy notice, and deployment order. An existing protocol-2 APK can be used for explicitly authorized RCA testing only; ordinary generated answers require the updated notice.

## Enable for your device

1. Extract the changed-file ZIP into the existing Android app repository root; commit and push.
2. In the existing RCA-enabled app, type `/debug-id`. Copy your session UID from the reply. This is not an API key.
3. Run **Deploy Ask Islam Connect AI (OpenAI via Groq)** in GitHub Actions, entering that UID in `rca_uid`. The backend authorizes it for two hours from the configuration step.
4. If the currently deployed app cannot answer `/debug-id`, deploy once with diagnostics disabled, then obtain the ID and run again. Reviewed local answers and the identity command remain available.
5. In that app session, send a synthetic test question, e.g.:

   ```
   /rca Islam ke pillars kya hain?
   /rca-fresh maa baap ke huqooq kya hain?
   ```

   `/rca` keeps normal cache routing. `/rca-fresh` skips cache reads/writes but retains reviewed direct answers, quotas and citation validation. A cache hit or reviewed answer can legitimately have no LLM request.

6. The reply includes an RCA Trace ID, even for many backend errors. Use the existing Copy Answer button to copy it. If the client itself times out before receiving a reply, search Logs Explorer for recent `ask-ai-rca` events.

## Inspect the trace

Open https://console.cloud.google.com/logs/query?project=actual-masjid-prayer-time and select the last 3 hours. Filter by the trace ID (replace the example):

```
jsonPayload.traceId="RCA-0123456789abcdef" OR textPayload:"RCA-0123456789abcdef" OR jsonPayload.message:"RCA-0123456789abcdef"
```

Or run in Cloud Shell:

```bash
TRACE_ID="RCA-0123456789abcdef"
gcloud logging read "jsonPayload.traceId=\"$TRACE_ID\" OR textPayload:\"$TRACE_ID\" OR jsonPayload.message:\"$TRACE_ID\"" --project=actual-masjid-prayer-time --freshness=3h --limit=250 --format=json > rca-logs.json
```

Download `rca-logs.json` from Cloud Shell. If your repository is available in Cloud Shell, you can additionally join the JSON chunks into one readable trace:

```bash
node functions-ask/export-rca.js "$TRACE_ID" < rca-logs.json > rca.json
```

A complete trace includes the received question, effective language and history, reviewed/cache route, quota result, corpus loading, lexical groups and candidate excerpts, returned planner text, validated plan, selected evidence, exact LLM request body (without headers), visible model output, validation acceptance/rejection reasons, and final returned answer. Timing is elapsed from trace creation. It is not a window into private internal model reasoning. A trace may be incomplete after a platform timeout; size caps mark omitted stages explicitly.

## Privacy and operation

Trace access requires the authenticated session UID set by a GitHub workflow operator AND an explicit /rca or /rca-fresh request. Normal questions, including from the allowlisted UID, do not get detailed traces. Authorization expires automatically. A normal redeploy with `rca_uid` blank also disables it. Do not test with personal/private information; logs contain question, recent conversation, source excerpts and visible model output. Restrict Cloud Logging IAM access and configure retention appropriately. Expiry stops future tracing; it does not delete already-stored logs.

No API credentials or provider thought parts are included intentionally; common credential patterns and the active provider key are redacted. Traced questions use normal AI allowances. Logging has a bounded per-request payload budget (512 KiB). Groq request, response and failure events are named groq_request, groq_response and groq_failure.

## Verification

120 automated tests passed in the prepared workspace, including authorized/expired/unauthorized mode, normal request isolation, cache and reviewed routes, both mocked provider phases, actual serialized request comparison, visible response capture, rejection reasons, secret redaction and chunk export. The actual live cloud logging and Groq connectivity still need verification by running the deployment workflow and a test question.
