# promote-todo.ps1 - move EZL-US-011..015 (and CLI/init feature cards) to Status=Todo
# on GitHub Project #2, so the runner picks them up.
# Run:  powershell -ExecutionPolicy Bypass -File "E:\Claude work\promote-todo.ps1"
$ErrorActionPreference = 'Stop'

$PROJECT_ID = 'PVT_kwHOAkMZF84BblRz'
$STATUS_FIELD = 'PVTSSF_lAHOAkMZF84BblRzzhWU0Jo'
$TODO_OPT = 'f75ad846'

# titles to promote (substring match against card title)
$WANT = @(
  'US-011',
  'US-012',
  'US-013',
  'US-014',
  'US-015'
)

Write-Host "Fetching project items..." -ForegroundColor Cyan
$raw = gh project item-list 2 --owner regiweb --format json -L 200 | ConvertFrom-Json
$items = $raw.items

$moved = 0
foreach ($w in $WANT) {
  $match = $items | Where-Object { $_.title -match $w }
  if (-not $match) { Write-Warning "card '$w' not found"; continue }
  foreach ($m in $match) {
    gh project item-edit --id $m.id --project-id $PROJECT_ID --field-id $STATUS_FIELD --single-select-option-id $TODO_OPT | Out-Null
    Write-Host ("  Todo <- {0}" -f $m.title) -ForegroundColor Green
    $moved++
  }
}
Write-Host "`nDone. $moved card(s) moved to Todo." -ForegroundColor Cyan
