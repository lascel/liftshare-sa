$ErrorActionPreference = "Stop"

$secretDir = Join-Path $env:LOCALAPPDATA "LiftShareSA"
$dpapiPath = Join-Path $secretDir "vps_root_password.dpapi"

if (-not (Test-Path -LiteralPath $dpapiPath)) {
  throw "Encrypted VPS root password file not found: $dpapiPath"
}

$encrypted = (Get-Content -LiteralPath $dpapiPath -Raw -Encoding UTF8).Trim()
$secure = ConvertTo-SecureString $encrypted
$bstr = [System.Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
try {
  $plain = [System.Runtime.InteropServices.Marshal]::PtrToStringAuto($bstr)
  Set-Clipboard -Value $plain
} finally {
  $plain = ""
  [System.Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)
}

Write-Host "Copied encrypted VPS root password to Windows clipboard cleanly (not printed to console)."
