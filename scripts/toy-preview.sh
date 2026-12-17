#!/usr/bin/env bash
# Print only the decrypted URL on stdout. The run ID on stderr can pin a specific build.
set -euo pipefail
cd "$(dirname "$0")/.."
target=${1:-}
args=(--log)
if [[ "$target" =~ ^[1-9][0-9]*$ ]]; then
  # Also supports previews created before source metadata was recorded.
  run=$target
else
  case "$target" in
    '') branch=$(git branch --show-current); tag='' ;;
    main|codex/expedition-product) branch=$target; tag='' ;;
    *) branch=main; tag=$target ;;
  esac
  source_run=$(GITHUB_REF_NAME="$branch" RELEASE_TAG="$tag" node scripts/resolve-toy-preview.mjs)
  read -r run attempt <<< "$source_run"
  args+=(--attempt "$attempt")
fi
echo "预览运行 ID $run" >&2
gh run view "$run" "${args[@]}" |
  sed -nE 's/^.*Toy preview \(encrypted\): ([A-Za-z0-9+\/=]+)$/\1/p' |
  openssl base64 -d -A |
  openssl pkeyutl -decrypt -inkey "$HOME/.toy/expedition/preview-key.pem" \
    -pkeyopt rsa_padding_mode:oaep -pkeyopt rsa_oaep_md:sha256
