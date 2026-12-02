param(
  [switch]$Build
)

$ErrorActionPreference = "Stop"

$secretDir = Join-Path $env:LOCALAPPDATA "LiftShareSA"
$tokenPath = Join-Path $secretDir "fb_token.dpapi"
$configPath = Join-Path $secretDir "fb_config.json"

$prevToken = $env:FACEBOOK_PAGE_ACCESS_TOKEN
$prevPageId = $env:FACEBOOK_PAGE_ID
$prevPageUrl = $env:FACEBOOK_PAGE_URL

try {
  if (Test-Path $configPath) {
    $cfg = Get-Content -Path $configPath -Raw | ConvertFrom-Json
    if ($cfg.pageId) { $env:FACEBOOK_PAGE_ID = [string]$cfg.pageId }
    if ($cfg.pageUrl) { $env:FACEBOOK_PAGE_URL = [string]$cfg.pageUrl }
  }

  if (Test-Path $tokenPath) {
    $encrypted = Get-Content -Path $tokenPath -Raw
    $secure = ConvertTo-SecureString ($encrypted.Trim())
    $bstr = [System.Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
    try {
      $env:FACEBOOK_PAGE_ACCESS_TOKEN = [System.Runtime.InteropServices.Marshal]::PtrToStringAuto($bstr)
    } finally {
      [System.Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)
    }
  }

  if ($Build) {
    docker compose up -d --build
  } else {
    docker compose up -d
  }
} finally {
  $env:FACEBOOK_PAGE_ACCESS_TOKEN = $prevToken
  $env:FACEBOOK_PAGE_ID = $prevPageId
  $env:FACEBOOK_PAGE_URL = $prevPageUrl
}
