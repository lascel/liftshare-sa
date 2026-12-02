param(
  [string]$PageId = "1454407147764436",
  [string]$PageUrl = ""
)

$ErrorActionPreference = "Stop"

$secretDir = Join-Path $env:LOCALAPPDATA "LiftShareSA"
New-Item -ItemType Directory -Force -Path $secretDir | Out-Null

$secureToken = Read-Host "Paste Facebook Page / System User Access Token" -AsSecureString
$encryptedToken = ConvertFrom-SecureString $secureToken

$tokenPath = Join-Path $secretDir "fb_token.dpapi"
Set-Content -Path $tokenPath -Value $encryptedToken -Encoding UTF8

if (-not $PageUrl) {
  $PageUrl = "https://www.facebook.com/$PageId"
}

$configPath = Join-Path $secretDir "fb_config.json"
$configObj = @{
  pageId = $PageId.Trim()
  pageUrl = $PageUrl.Trim()
} | ConvertTo-Json
Set-Content -Path $configPath -Value $configObj -Encoding UTF8

Write-Host "Saved encrypted Facebook token to DPAPI store and updated non-secret config ($PageId)."
