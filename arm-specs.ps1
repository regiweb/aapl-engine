# arm-specs.ps1 - set issue bodies for US-012..015 from spec files; park FR-004 in backlog.
# Run:  powershell -ExecutionPolicy Bypass -File "F:\Install\Obsidian\storage\Olegzam\Claude Work\3. Projects\1. AI Dev Team\01. Projects\01. Internal Projects\03. AAPL Autopilot\01. Development\arm-specs.ps1"
$ErrorActionPreference = 'Stop'

$REPO = 'regiweb/saas-template'
$TASKS = 'F:\Install\Obsidian\storage\Olegzam\Claude Work\3. Projects\1. AI Dev Team\01. Projects\02. Commercial Products\01. EZ Launch\06. Tasks'
$PROJECT_ID = 'PVT_kwHOAkMZF84BblRzzhWU0Jo'  # placeholder, overwritten below
$PROJECT_ID = 'PVT_kwHOAkMZF84BblRz'
$STATUS_FIELD = 'PVTSSF_lAHOAkMZF84BblRzzhWU0Jo'

$map = @(
  @{ code = 'US-012'; file = 'EZL-US-012.md' },
  @{ code = 'US-013'; file = 'EZL-US-013.md' },
  @{ code = 'US-014'; file = 'EZL-US-014.md' },
  @{ code = 'US-015'; file = 'EZL-US-015.md' },
  @{ code = 'FR-004'; file = 'EZL-FR-004.md' }
)

Write-Host "Setting issue bodies from spec files..." -ForegroundColor Cyan
foreach ($m in $map) {
  $issue = gh issue list --repo $REPO --search "$($m.code) in:title" --state open --json number,title -L 5 |
    ConvertFrom-Json | Select-Object -First 1
  if (-not $issue) { Write-Warning "$($m.code): issue not found"; continue }
  gh issue edit $issue.number --repo $REPO --body-file (Join-Path $TASKS $m.file) | Out-Null
  Write-Host ("  spec -> #{0} {1}" -f $issue.number, $m.code) -ForegroundColor Green
}

# Park FR-004 in backlog (clear Status) - security RBAC needs decompose + human review, not this batch
Write-Host "`nParking FR-004 in backlog..." -ForegroundColor Yellow
$items = gh project item-list 2 --owner regiweb --format json -L 200 |
  ConvertFrom-Json | Select-Object -ExpandProperty items
$fr = $items | Where-Object { $_.title -match 'FR-004' } | Select-Object -First 1
if ($fr) {
  gh project item-edit --id $fr.id --project-id $PROJECT_ID --field-id $STATUS_FIELD --clear | Out-Null
  Write-Host "  FR-004 parked (held for decompose + review)" -ForegroundColor Yellow
}

Write-Host "`nArmed US-012..015 with specs (in Todo). FR-004 specced but parked. Ready for runner." -ForegroundColor Cyan
