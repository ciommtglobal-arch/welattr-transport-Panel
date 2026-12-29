#!/bin/sh
set -eu
# Run only in an approved isolated build environment. No provider calls.
rm -f scripts/.render-panel-build-binding.json
test "${VITE_CLERK_PROXY_URL:-}" = 'https://panel.mmtglobal.com.tr/api/__clerk' || { echo 'Invalid VITE_CLERK_PROXY_URL' >&2; exit 1; }
case "${VITE_CLERK_PUBLISHABLE_KEY:-}" in pk_live_*) ;; *) echo 'Production VITE_CLERK_PUBLISHABLE_KEY required' >&2; exit 1;; esac
pnpm install --frozen-lockfile --prod=false
pnpm run typecheck
pnpm --filter @workspace/api-server run build
BASE_PATH=/ pnpm --filter @workspace/mmt-global-website run build
BASE_PATH=/kasa/ pnpm --filter @workspace/kasa run build
node --test scripts/render-panel-gateway.test.cjs scripts/render-panel-clerk-binding.test.cjs
node scripts/render-panel-clerk-binding.cjs --record-build
