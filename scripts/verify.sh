#!/usr/bin/env bash
set -euo pipefail
npm run build
npm run lint
npm test
docker compose -f compose.yaml -f compose.profiles.yaml exec -T processor pytest -p no:cacheprovider -q
node tests/integration.mjs
node --test tests/live-security.mjs
npx playwright test
