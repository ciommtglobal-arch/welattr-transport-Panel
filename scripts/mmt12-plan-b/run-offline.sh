#!/usr/bin/env bash
# Local-only; no downloads, provider calls, DB, Replit, deployment or repo writes.
set -euo pipefail
umask 077
root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
patch="$root/scripts/mmt12-plan-b-issuer-allowlist-draft.patch"
printf '%s  %s\n' f4ec9bd30805fa0b1ddfe8e1498e7994fb0bc4dffb99837bc8f671b6ece1a604 "$patch" | sha256sum -c -
for f in artifacts/api-server/src/lib/clerkProductionBinding.ts artifacts/api-server/src/lib/liveExternalSend.ts telegram-bot/external_send.py; do
  mkdir -p "$tmp/$(dirname "$f")"
  cp "$root/$f" "$tmp/$f"
done
cp "$root/scripts/mmt12-plan-b/"{plan-b-offline.test.mjs,telegram-guard-offline.test.py} "$tmp/"
cp "$patch" "$tmp/draft.patch"
cd "$tmp"
git apply --check draft.patch
git apply draft.patch
echo PATCH_APPLY_PASS
node --version
python3 --version
# Node native TypeScript strip requires Node >=22.6. No package install; unavailable -> STOP.
env -i PATH="$PATH" HOME="$tmp" ALLOW_LIVE_EXTERNAL_SEND=false node --experimental-strip-types --test plan-b-offline.test.mjs
env -i PATH="$PATH" HOME="$tmp" ALLOW_LIVE_EXTERNAL_SEND=false python3 -B telegram-guard-offline.test.py
echo OFFLINE_PROOF_PASS
