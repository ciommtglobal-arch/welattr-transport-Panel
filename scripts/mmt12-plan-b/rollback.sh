#!/usr/bin/env bash
# NO-GO: dry-run only unless separate CIO explicit rollback authorization.
set +x
set -euo pipefail
service=srv-dbj1jme7bikc73e5lupg
deploy=dep-dc5tpr97lnhs73das7fg
commit=dcc9eb2467281c09182796855968aad16c85a7d4
if [[ "${1:-}" != "--execute" ]]; then
 printf 'DRY_RUN_ONLY service=%s deploy=%s commit=%s\n' "$service" "$deploy" "$commit"
 exit 0
fi
[[ "${CIO_ROLLBACK_APPROVAL:-}" == "$commit" && "${ROLLBACK_PREFLIGHT_VERIFIED:-}" == "true" && -n "${RENDER_API_KEY:-}" ]] || { echo 'REFUSED: separate CIO rollback approval and verified preflight required' >&2; exit 1; }
# Preflight must verify target artifact retained, correct service and current active config,
# auto-deploy OFF, previous secure environment/DB and write-replay protection.
# Never run in an AI chat/log. Keep token out of argv; avoid printing raw response.
printf 'header = "Authorization: Bearer %s"\n' "$RENDER_API_KEY" | curl --config - --silent --show-error --fail --request POST --header 'Content-Type: application/json' --data "{\"deployId\":\"$deploy\"}" --output /dev/null --write-out 'ROLLBACK_HTTP=%{http_code}\n' "https://api.render.com/v1/services/$service/rollback"
