$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
$copy = node scripts/fresh-copy.mjs
Push-Location -LiteralPath $copy
$oldPort = $env:STRATA_PORT
$oldUrl = $env:STRATA_URL
$env:STRATA_PORT = '8089'
$env:STRATA_URL = 'http://127.0.0.1:8089'
$project = 'strata-fresh-' + (Split-Path -Leaf $copy).Split('-')[-1].ToLowerInvariant()
$duration = [Diagnostics.Stopwatch]::StartNew()
try {
    npm.cmd ci --no-audit --no-fund
    node scripts/setup.mjs
    $localEnv = (Get-Content -Raw -LiteralPath .env) -replace '(?m)^STRATA_PORT=\d+', 'STRATA_PORT=8089'
    Set-Content -LiteralPath .env -Value $localEnv -Encoding utf8 -NoNewline
    wsl -d Ubuntu-24.04 -- docker compose -p $project up --build -d --wait
    node scripts/seed.mjs
    node tests/integration.mjs
    wsl -d Ubuntu-24.04 -- docker compose -p $project down
    wsl -d Ubuntu-24.04 -- docker compose -p $project up -d --wait
    node --input-type=module -e "import {login,json} from './scripts/client.mjs';const {accessToken:token}=await login('engineer@atlas.test');const fleet=await json('/fleet',{token});const incidents=await json('/incidents',{token});if(fleet.length!==32||!fleet.every(v=>v.telemetry)||!incidents.some(i=>i.status==='RESOLVED'))process.exit(1);console.log(JSON.stringify({fleet:fleet.length,incidents:incidents.length,restartPersistence:'passed'}));"
    Write-Output "Fresh verification in $([Math]::Round($duration.Elapsed.TotalSeconds, 1)) seconds. Temporary project $project."
} finally {
    wsl -d Ubuntu-24.04 -- docker compose -p $project down
    $env:STRATA_PORT = $oldPort
    $env:STRATA_URL = $oldUrl
    Pop-Location
}
