#!/usr/bin/env bash
# Download immutable artifacts only from completed runs of the same workflow,
# repository and checked-out commit. No provider calls or credentials in reports.
set -euo pipefail
mode="${1:-resume}"
dest="${2:?checkpoint destination required}"
explicit="${3:-}"
[[ "$mode" == resume || "$mode" == release ]] || { echo "Invalid checkpoint mode"; exit 1; }
[[ "${GITHUB_SHA:-}" =~ ^[0-9a-f]{40}$ ]] || { echo "Invalid checked-out commit"; exit 1; }
[[ -n "${GITHUB_REPOSITORY:-}" && -n "${GITHUB_RUN_ID:-}" ]] || { echo "Missing GitHub run context"; exit 1; }
mkdir -p "$dest"
api="repos/$GITHUB_REPOSITORY/actions"
workflow_id="$(gh api "$api/workflows/ask-ai-live-evaluation.yml" --jq .id)"
valid_run() {
  jq -e --arg sha "$GITHUB_SHA" --arg repo "$GITHUB_REPOSITORY" --arg wid "$workflow_id" --arg current "$GITHUB_RUN_ID" --arg mode "$mode" '
    .head_sha == $sha and .head_repository.full_name == $repo and
    .status == "completed" and (.workflow_id|tostring) == $wid and
    (.id|tostring) != $current and
    ($mode != "release" or .conclusion == "success")' >/dev/null
}
if [[ -n "$explicit" ]]; then
  [[ "$explicit" =~ ^[0-9]+$ ]] || { echo "Invalid resume run ID"; exit 1; }
  gh api "$api/runs/$explicit" | valid_run
  ids="$explicit"
else
  # API errors are fatal rather than silently starting another costly fresh run.
  runs="$(gh api --paginate "$api/workflows/ask-ai-live-evaluation.yml/runs?head_sha=$GITHUB_SHA&status=completed&per_page=100")"
  ids="$(jq -r --arg sha "$GITHUB_SHA" --arg repo "$GITHUB_REPOSITORY" --arg wid "$workflow_id" --arg current "$GITHUB_RUN_ID" --arg mode "$mode" '
    .workflow_runs[] | select(.head_sha == $sha and .head_repository.full_name == $repo and
    .status == "completed" and (.workflow_id|tostring) == $wid and
    (.id|tostring) != $current and ($mode != "release" or .conclusion == "success")) | .id' <<< "$runs")"
fi
count=0
while IFS= read -r run; do
  [[ -n "$run" ]] || continue
  [[ "$run" =~ ^[0-9]+$ ]] || { echo "Invalid returned run ID"; exit 1; }
  artifacts="$(gh api --paginate "$api/runs/$run/artifacts?per_page=100")"
  if ! jq -s -e 'any(.[] | .artifacts[]; .name=="hybrid-ai-evaluation" and .expired==false)' <<< "$artifacts" >/dev/null; then
    if [[ -n "$explicit" ]]; then echo "Checkpoint artifact missing or expired for $run"; exit 1; fi
    continue
  fi
  mkdir -p "$dest/$run"
  gh run download "$run" --repo "$GITHUB_REPOSITORY" --name hybrid-ai-evaluation --dir "$dest/$run"
  if [[ ! -s "$dest/$run/live-question-results.json" ]]; then
    if [[ -n "$explicit" ]]; then echo "Live QA checkpoint missing for $run"; exit 1; fi
    continue
  fi
  count=$((count+1))
done <<< "$ids"
echo "Same-commit QA report artifacts found: $count"
if [[ "$mode" == release && "$count" == 0 ]]; then
  echo "Deployment blocked: no same-commit live QA artifact found."
  exit 1
fi
