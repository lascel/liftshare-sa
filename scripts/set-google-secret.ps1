param(
  [string]$ClientId = ""
)

$ErrorActionPreference = "Stop"

$secretDir = Join-Path $env:LOCALAPPDATA "LiftShareSA"
New-Item -ItemType Directory -Force -Path $secretDir | Out-Null

if (-not $ClientId) {
  $ClientId = Read-Host "Paste Google OAuth Client ID (e.g. xxx.apps.googleusercontent.com)"
}

$secureSecret = Read-Host "Paste Google OAuth Client Secret" -AsSecureString
$encryptedSecret = ConvertFrom-SecureString $secureSecret

$secretPath = Join-Path $secretDir "google_secret.dpapi"
Set-Content -Path $secretPath -Value $encryptedSecret -Encoding UTF8

$configPath = Join-Path $secretDir "google_config.json"
$configObj = @{
  clientId = $ClientId.Trim()
} | ConvertTo-Json
Set-Content -Path $configPath -Value $configObj -Encoding UTF8

Write-Host "Saved encrypted Google OAuth Client Secret to DPAPI store and updated google_config.json."
