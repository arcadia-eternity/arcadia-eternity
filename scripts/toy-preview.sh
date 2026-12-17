#!/usr/bin/env bash
# Read the author preview URL without posting it in a public repository.
set -euo pipefail
run=${1:?Usage: bash scripts/toy-preview.sh RUN_ID}
[[ "$run" =~ ^[1-9][0-9]+$ ]]
gh run view "$run" --log |
  sed -nE 's/^.*Toy preview \(encrypted\): ([A-Za-z0-9+\/=]+)$/\1/p' |
  openssl base64 -d -A |
  openssl pkeyutl -decrypt -inkey "$HOME/.toy/expedition/preview-key.pem" \
    -pkeyopt rsa_padding_mode:oaep -pkeyopt rsa_oaep_md:sha256
