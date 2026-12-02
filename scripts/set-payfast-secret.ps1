param(
  [switch]$Sandbox,
  [switch]$ClearPassphrase
)

$ErrorActionPreference = "Stop"

$secretDir = Join-Path $env:LOCALAPPDATA "LiftShareSA"
New-Item -ItemType Directory -Force -Path $secretDir | Out-Null

$secureMerchantId = Read-Host "Enter PayFast Merchant ID" -AsSecureString
$secureMerchantKey = Read-Host "Enter PayFast Merchant Key" -AsSecureString
$securePassphrase = Read-Host "Enter PayFast Passphrase (leave blank if none)" -AsSecureString

$idPath = Join-Path $secretDir "payfast_merchant_id.dpapi"
$keyPath = Join-Path $secretDir "payfast_merchant_key.dpapi"
$passPath = Join-Path $secretDir "payfast_passphrase.dpapi"
$configPath = Join-Path $secretDir "payfast_config.json"

Set-Content -Path $idPath -Value (ConvertFrom-SecureString $secureMerchantId) -Encoding UTF8
Set-Content -Path $keyPath -Value (ConvertFrom-SecureString $secureMerchantKey) -Encoding UTF8

$bstr = [System.Runtime.InteropServices.Marshal]::SecureStringToBSTR($securePassphrase)
try {
  $plainPass = [System.Runtime.InteropServices.Marshal]::PtrToStringAuto($bstr)
  if ($plainPass) {
    Set-Content -Path $passPath -Value (ConvertFrom-SecureString $securePassphrase) -Encoding UTF8
  } elseif ($ClearPassphrase -and (Test-Path $passPath)) {
    Remove-Item -Path $passPath -Force
  }
} finally {
  [System.Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)
}

$cfgObj = @{
  sandbox = [bool]$Sandbox
} | ConvertTo-Json
Set-Content -Path $configPath -Value $cfgObj -Encoding UTF8

Write-Host "Saved encrypted PayFast credentials to DPAPI store (sandbox=$($Sandbox.IsPresent))."
