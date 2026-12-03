param(
  [ValidateSet("liftshare", "radius", "clubrugby")]
  [string]$Server = "liftshare"
)

$ErrorActionPreference = "Stop"

$fileMap = @{
  liftshare = "vps_root_password.dpapi"
  radius    = "vps_102_68_98_235_root.dpapi"
  clubrugby = "vps_160_119_248_160_root.dpapi"
}

$secretDir = Join-Path $env:LOCALAPPDATA "LiftShareSA"
$dpapiPath = Join-Path $secretDir $fileMap[$Server]

if (-not (Test-Path -LiteralPath $dpapiPath)) {
  throw "Encrypted VPS root password file not found for '$Server': $dpapiPath"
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

Write-Host "Copied encrypted '$Server' VPS root password to Windows clipboard cleanly (not printed to console)."
