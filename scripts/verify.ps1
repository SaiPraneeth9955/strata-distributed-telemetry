$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
$compose = @('compose','-f','compose.yaml','-f','compose.profiles.yaml')
npm.cmd run build
npm.cmd run lint
npm.cmd test
wsl -d Ubuntu-24.04 -- docker @compose exec -T processor pytest -p no:cacheprovider -q
node tests/integration.mjs
node --test tests/live-security.mjs
npx.cmd playwright test
