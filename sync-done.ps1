# sync-done.ps1 - mark cards that are already merged to main as Done on the board.
# #34 MODULE-SPEC (shows Todo) and #35 US-010 (shows Review) are both in main.
# Run:  powershell -ExecutionPolicy Bypass -File "F:\Install\Obsidian\storage\Olegzam\Claude Work\3. Projects\1. AI Dev Team\01. Projects\01. Internal Projects\03. AAPL Autopilot\01. Development\sync-done.ps1"
$ErrorActionPreference = 'Stop'

$PROJECT_ID = 'PVT_kwHOAkMZF84BblRz'
$STATUS_FIELD = 'PVTSSF_lAHOAkMZF84BblRzzhWU0Jo'
$DONE_OPT = '98236657'

# cards already merged to main -> Done
$WANT = @('MODULE-SPEC', 'US-010')

Write-Host "Fetching project items..." -ForegroundColor Cyan
$items = gh project item-list 2 --owner regiweb --format json -L 200 |
  ConvertFrom-Json | Select-Object -ExpandProperty items

$moved = 0
foreach ($w in $WANT) {
  $m = $items | Where-Object { $_.title -match $w } | Select-Object -First 1
  if (-not $m) { Write-Warning "card '$w' not found"; continue }
  gh project item-edit --id $m.id --project-id $PROJECT_ID --field-id $STATUS_FIELD --single-select-option-id $DONE_OPT | Out-Null
  Write-Host ("  Done <- {0}" -f $m.title) -ForegroundColor Green
  $moved++
}
Write-Host "`n$moved card(s) marked Done. Board now matches main." -ForegroundColor Cyan
