#!/usr/bin/env bash
# Print only the preview URL on stdout. The run ID on stderr can pin a specific build.
set -euo pipefail
cd "$(dirname "$0")/.."
target=${1:-}
run_id=''
tag=''
if [[ "$target" =~ ^[1-9][0-9]*$ ]]; then
  run_id=$target
  branch=$(gh run view "$run_id" --json headBranch --jq .headBranch)
else
  case "$target" in
    '') branch=$(git branch --show-current) ;;
    main|codex/expedition-release) branch=$target ;;
    *) branch=main; tag=$target ;;
  esac
fi
source_run=$(GITHUB_REF_NAME="$branch" RELEASE_TAG="$tag" PREVIEW_RUN="$run_id" node scripts/resolve-toy-preview.mjs)
read -r run attempt <<< "$source_run"
echo "预览运行 ID $run" >&2
logs=$(gh run view "$run" --log --attempt "$attempt")
url=$(sed -nE 's|^.*Toy preview: (https://www\.bilibili\.com/toy/preview/[^[:space:]]+)[[:space:]]*$|\1|p' <<< "$logs")
if [[ -n "$url" ]]; then
  printf '%s\n' "$url"
  exit 0
fi
# Older runs only logged encrypted previews.
printf '%s\n' "$logs" |
  sed -nE 's/^.*Toy preview \(encrypted\): ([A-Za-z0-9+\/=]+)$/\1/p' |
  openssl base64 -d -A |
  openssl pkeyutl -decrypt -inkey "$HOME/.toy/expedition/preview-key.pem" \
    -pkeyopt rsa_padding_mode:oaep -pkeyopt rsa_oaep_md:sha256
