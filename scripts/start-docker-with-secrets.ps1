param(
  [switch]$Build
)

$ErrorActionPreference = "Stop"

$secretDir = Join-Path $env:LOCALAPPDATA "LiftShareSA"
$tokenPath = Join-Path $secretDir "fb_token.dpapi"
$adminPwPath = Join-Path $secretDir "admin_password.dpapi"
$configPath = Join-Path $secretDir "fb_config.json"
$pfConfigPath = Join-Path $secretDir "payfast_config.json"
$pfIdPath = Join-Path $secretDir "payfast_merchant_id.dpapi"
$pfKeyPath = Join-Path $secretDir "payfast_merchant_key.dpapi"
$pfPassPath = Join-Path $secretDir "payfast_passphrase.dpapi"

$prevToken = $env:FACEBOOK_PAGE_ACCESS_TOKEN
$prevPageId = $env:FACEBOOK_PAGE_ID
$prevPageUrl = $env:FACEBOOK_PAGE_URL
$prevAdminPw = $env:ADMIN_PASSWORD
$prevPfSandbox = $env:PAYFAST_SANDBOX
$prevPfId = $env:PAYFAST_MERCHANT_ID
$prevPfKey = $env:PAYFAST_MERCHANT_KEY
$prevPfPass = $env:PAYFAST_PASSPHRASE

function Unprotect-DpapiFile([string]$path) {
  $encrypted = Get-Content -Path $path -Raw
  $secure = ConvertTo-SecureString ($encrypted.Trim())
  $bstr = [System.Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
  try {
    return [System.Runtime.InteropServices.Marshal]::PtrToStringAuto($bstr)
  } finally {
    [System.Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)
  }
}

try {
  if (Test-Path $configPath) {
    $cfg = Get-Content -Path $configPath -Raw | ConvertFrom-Json
    if ($cfg.pageId) { $env:FACEBOOK_PAGE_ID = [string]$cfg.pageId }
    if ($cfg.pageUrl) { $env:FACEBOOK_PAGE_URL = [string]$cfg.pageUrl }
  }

  if (Test-Path $tokenPath) {
    $env:FACEBOOK_PAGE_ACCESS_TOKEN = Unprotect-DpapiFile $tokenPath
  }

  if (Test-Path $adminPwPath) {
    $env:ADMIN_PASSWORD = Unprotect-DpapiFile $adminPwPath
  }

  if (Test-Path $pfConfigPath) {
    $pfCfg = Get-Content -Path $pfConfigPath -Raw | ConvertFrom-Json
    if ($null -ne $pfCfg.sandbox) {
      $env:PAYFAST_SANDBOX = $(if ([bool]$pfCfg.sandbox) { "true" } else { "false" })
    }
  }

  if (Test-Path $pfIdPath) {
    $env:PAYFAST_MERCHANT_ID = Unprotect-DpapiFile $pfIdPath
  }

  if (Test-Path $pfKeyPath) {
    $env:PAYFAST_MERCHANT_KEY = Unprotect-DpapiFile $pfKeyPath
  }

  if (Test-Path $pfPassPath) {
    $env:PAYFAST_PASSPHRASE = Unprotect-DpapiFile $pfPassPath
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
  $env:ADMIN_PASSWORD = $prevAdminPw
  $env:PAYFAST_SANDBOX = $prevPfSandbox
  $env:PAYFAST_MERCHANT_ID = $prevPfId
  $env:PAYFAST_MERCHANT_KEY = $prevPfKey
  $env:PAYFAST_PASSPHRASE = $prevPfPass
}
