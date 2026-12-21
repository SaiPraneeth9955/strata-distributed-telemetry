# Verification

Run from the project directory using `npm ci`, `npx playwright install chromium`, `node scripts/setup.mjs`, `docker compose up --build -d --wait`, and `node scripts/seed.mjs`. Then run `bash scripts/verify.sh` or `./scripts/verify.ps1` for the core checks.

The [release review](REVIEW.md) records the latest backend, browser, accessibility and recovery results. The measurements below are the earlier acceptance baseline.

| Check | Evidence |
| --- | --- |
| API and storage behavior | [Live integration result](evidence/api-integration.json) |
| Python schema and rules | [Pytest output](evidence/python-tests.txt) |
| Browser workflows and responsive layout | [Chromium results](evidence/browser-results.txt) |
| Axe overview check | [Violation report](evidence/axe-overview.json) |
| Optional profiles | [Neo4j, Elasticsearch, n8n and Prometheus functional results](evidence/full-profiles.json) |
| Labeled detector evaluation | [Synthetic cases and raw outcomes](evidence/detector-evaluation.json) |
| Temporary-copy install and service restart | [Fresh project log](evidence/fresh-install.txt) |
| Named volumes after a full shutdown | [Isolated volume recovery](evidence/fresh-volume-restart.json) |
| Projection reconciliation | [Boreal repair](evidence/reconciliation.json), [Atlas search and graph comparison](evidence/reconciliation-atlas.json) |
| Package advisories | [npm audit](evidence/npm-audit.txt), [Python advisory check](evidence/python-audit.txt) |
| Local benchmarks | [Raw results and methodology](BENCHMARK_RESULTS.md) |

Chromium checked overview reflow at 390, 1024, 1366, 1440 and 1920 pixels, a keyboard command shortcut, fleet inspection, read-only controls, replay controls and WebGL rendering. The automated accessibility scope was the desktop overview, including the visible accessibility labels. Screen-reader testing and exhaustive accessibility coverage remain open.

The labeled 40-frame synthetic replay yielded nine true positives, one false positive, and five false negatives. Precision was 90% and recall was 64.3%. Mean detection delay was one second among the four scenarios with a detected fault. A brief spike alerted once, and the sustained fault beneath the fixed rule threshold was missed. These results describe the labeled fixtures.

The temporary copy needed 142.9 seconds for dependency installation, builds with cached image layers, fresh service startup, seed, login, incident verification, and restart checks. A subsequent full shutdown and startup preserved 32 Atlas vehicle histories and seven incidents, including the resolved test incident.
