# reset-empty-review.ps1 - return EZL cards that are in Review but have NO linked PR
# back to Todo, so the runner re-processes them with a live SSH key.
# Run:  powershell -ExecutionPolicy Bypass -File "F:\Install\Obsidian\storage\Olegzam\Claude Work\3. Projects\1. AI Dev Team\01. Projects\01. Internal Projects\03. AAPL Autopilot\01. Development\reset-empty-review.ps1"
$ErrorActionPreference = 'Stop'

$PROJECT_ID = 'PVT_kwHOAkMZF84BblRz'
$STATUS_FIELD = 'PVTSSF_lAHOAkMZF84BblRzzhWU0Jo'
$TODO_OPT = 'f75ad846'

# cards confirmed empty-Review (no PR) from the board
$WANT = @('US-012', 'US-013', 'US-014', 'US-015', 'FR-004')

Write-Host "Fetching project items..." -ForegroundColor Cyan
$items = gh project item-list 2 --owner regiweb --format json -L 200 |
  ConvertFrom-Json | Select-Object -ExpandProperty items

$moved = 0
foreach ($w in $WANT) {
  $m = $items | Where-Object { $_.title -match $w } | Select-Object -First 1
  if (-not $m) { Write-Warning "card '$w' not found"; continue }
  gh project item-edit --id $m.id --project-id $PROJECT_ID --field-id $STATUS_FIELD --single-select-option-id $TODO_OPT | Out-Null
  Write-Host ("  Todo <- {0}" -f $m.title) -ForegroundColor Green
  $moved++
}
Write-Host "`n$moved card(s) reset to Todo. Re-run the runner (with key loaded) to process them." -ForegroundColor Cyan
