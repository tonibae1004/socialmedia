# Connect studio e-mail sending to the Gmail relay that the mail site already uses.
# Reads GMAIL_USER, GMAIL_APP_PASSWORD and MAIL_RELAY_SECRET from the mail site's .env
# (two folders up) and stores them as secrets of the weplatform-studio Worker.
# Values are never printed. Run from anywhere:  .\connect-mail.ps1
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
$envFile = Join-Path $PSScriptRoot '..\..\.env'
if (-not (Test-Path -LiteralPath $envFile)) { Write-Host "Cannot find .env at $envFile"; exit 1 }

$vals = @{}
foreach ($line in Get-Content -LiteralPath $envFile -Encoding UTF8) {
  if ($line -match '^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=(.*)$') {
    $name = $Matches[1]; $v = $Matches[2].Trim()
    if ($v.Length -ge 2 -and (($v.StartsWith('"') -and $v.EndsWith('"')) -or ($v.StartsWith("'") -and $v.EndsWith("'")))) { $v = $v.Substring(1, $v.Length - 2) }
    $vals[$name] = $v
  }
}

$keys = 'GMAIL_USER', 'GMAIL_APP_PASSWORD', 'MAIL_RELAY_SECRET'
$missing = $keys | Where-Object { -not $vals[$_] }
if ($missing) { Write-Host ("Empty in .env: " + ($missing -join ', ')); exit 1 }

foreach ($k in $keys) {
  Write-Host "Saving $k to the studio Worker ..."
  $vals[$k] | npx --yes wrangler secret put $k
  if ($LASTEXITCODE -ne 0) { Write-Host "Failed to save $k"; exit 1 }
}
Write-Host ""
Write-Host "Done. Studio > Contact menu > Send panel: click 'test send' to check delivery."
