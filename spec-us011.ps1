# spec-us011.ps1 - set US-011 issue body from spec file, move its card to Todo.
# Run:  powershell -ExecutionPolicy Bypass -File "F:\Install\Obsidian\storage\Olegzam\Claude Work\3. Projects\1. AI Dev Team\01. Projects\01. Internal Projects\03. AAPL Autopilot\01. Development\spec-us011.ps1"
$ErrorActionPreference = 'Stop'

$REPO = 'regiweb/saas-template'
$SPEC = 'F:\Install\Obsidian\storage\Olegzam\Claude Work\3. Projects\1. AI Dev Team\01. Projects\02. Commercial Products\01. EZ Launch\06. Tasks\EZL-US-011.md'
$PROJECT_ID = 'PVT_kwHOAkMZF84BblRz'
$STATUS_FIELD = 'PVTSSF_lAHOAkMZF84BblRzzhWU0Jo'
$TODO_OPT = 'f75ad846'

# 1. find the US-011 issue
$issue = gh issue list --repo $REPO --search 'US-011 in:title' --state open --json number,title -L 5 |
  ConvertFrom-Json | Select-Object -First 1
if (-not $issue) { Write-Error 'US-011 issue not found by title'; exit 1 }
Write-Host ("Issue #{0}: {1}" -f $issue.number, $issue.title) -ForegroundColor Cyan

# 2. set issue body from spec file
gh issue edit $issue.number --repo $REPO --body-file $SPEC | Out-Null
Write-Host '  body set from spec file' -ForegroundColor Green

# 3. move its project card to Todo
$item = gh project item-list 2 --owner regiweb --format json -L 200 |
  ConvertFrom-Json | Select-Object -ExpandProperty items |
  Where-Object { $_.title -match 'US-011' } | Select-Object -First 1
if ($item) {
  gh project item-edit --id $item.id --project-id $PROJECT_ID --field-id $STATUS_FIELD --single-select-option-id $TODO_OPT | Out-Null
  Write-Host '  card -> Todo' -ForegroundColor Green
} else {
  Write-Warning 'card not found on board (check title)'
}
Write-Host "`nUS-011 armed: spec in issue body, card in Todo. Start the runner next." -ForegroundColor Cyan
