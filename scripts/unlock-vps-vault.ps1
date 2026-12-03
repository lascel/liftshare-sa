param(
  [Parameter(Mandatory=$true)]
  [string]$VaultFile,
  [ValidateSet("liftshare", "radius", "clubrugby", "none")]
  [string]$CopyServer = "none",
  [switch]$RestoreDpapi
)

$ErrorActionPreference = "Stop"

if (-not (Test-Path -LiteralPath $VaultFile)) {
  throw "Vault file not found: $VaultFile"
}

$html = Get-Content -LiteralPath $VaultFile -Raw -Encoding UTF8
$m = [regex]::Match($html, '<script\s+id=["'']vault-data["'']\s+type=["'']application/json["'']\s*>(.*?)</script>', [System.Text.RegularExpressions.RegexOptions]::Singleline)
if (-not $m.Success) {
  throw "Could not locate encrypted vault-data JSON block inside $VaultFile"
}
$envelopeJson = $m.Groups[1].Value.Trim()

$secPass = Read-Host "Enter master passphrase to unlock vault" -AsSecureString
$bstr = [System.Runtime.InteropServices.Marshal]::SecureStringToBSTR($secPass)
$passPlain = ""
try {
  $passPlain = [System.Runtime.InteropServices.Marshal]::PtrToStringAuto($bstr)
} finally {
  [System.Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)
}

$pyDecrypt = @'
import base64, json, sys
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.pbkdf2 import PBKDF2HMAC

req = json.load(sys.stdin)
env = req["envelope"]
passphrase = req["passphrase"].encode("utf-8")
kdf = PBKDF2HMAC(
    algorithm=hashes.SHA256(),
    length=32,
    salt=base64.b64decode(env["salt"]),
    iterations=int(env["iterations"]),
)
key = kdf.derive(passphrase)
plain = AESGCM(key).decrypt(
    base64.b64decode(env["iv"]),
    base64.b64decode(env["ciphertext"]),
    None,
)
print(plain.decode("utf-8"))
'@

$stdinPayload = @{
  passphrase = $passPlain
  envelope   = ($envelopeJson | ConvertFrom-Json)
} | ConvertTo-Json -Depth 6 -Compress
$passPlain = ""

$pyB64 = [Convert]::ToBase64String([System.Text.Encoding]::UTF8.GetBytes($pyDecrypt))
$decryptedJson = ""
$payload = $null

try {
  $decryptedJson = $stdinPayload | python -c "import base64; exec(base64.b64decode('$pyB64').decode('utf-8'))"
  if ($LASTEXITCODE -ne 0 -or -not $decryptedJson) {
    throw "Incorrect master passphrase or corrupted vault."
  }
  $stdinPayload = ""
  $payload = $decryptedJson | ConvertFrom-Json
  $decryptedJson = ""

  $servers = @($payload.servers)
  if ($servers.Count -eq 0) {
    throw "Vault contains zero servers."
  }

  if ($RestoreDpapi) {
    $secretDir = Join-Path $env:LOCALAPPDATA "LiftShareSA"
    New-Item -ItemType Directory -Force -Path $secretDir | Out-Null
    foreach ($s in $servers) {
      if (-not $s.dpapiFile -or -not $s.password) { continue }
      $sec = ConvertTo-SecureString ([string]$s.password) -AsPlainText -Force
      $outPath = Join-Path $secretDir ([string]$s.dpapiFile)
      Set-Content -Path $outPath -Value (ConvertFrom-SecureString $sec) -Encoding UTF8
    }
    Write-Host "Restored $($servers.Count) encrypted DPAPI password file(s) to $secretDir."
  }

  $targetAlias = $CopyServer
  if ($targetAlias -eq "none" -and -not $RestoreDpapi) {
    Write-Host "Available servers in vault:"
    for ($i = 0; $i -lt $servers.Count; $i++) {
      Write-Host "  [$i] $($servers[$i].name) ($($servers[$i].host))"
    }
    $choice = Read-Host "Enter server index to copy password to clipboard (or press Enter to skip)"
    if ($choice -match '^\d+$' -and [int]$choice -lt $servers.Count) {
      $picked = $servers[[int]$choice]
      Set-Clipboard -Value ([string]$picked.password)
      Write-Host "Copied password for '$($picked.name)' to clipboard cleanly (not printed)."
    }
  } elseif ($targetAlias -ne "none") {
    $dpapiLookup = @{
      liftshare = "vps_root_password.dpapi"
      radius    = "vps_102_68_98_235_root.dpapi"
      clubrugby = "vps_160_119_248_160_root.dpapi"
    }
    $picked = $servers | Where-Object {
      $_.id -eq $targetAlias -or $_.dpapiFile -eq $dpapiLookup[$targetAlias]
    } | Select-Object -First 1
    if (-not $picked) {
      throw "Server '$targetAlias' not found inside vault."
    }
    Set-Clipboard -Value ([string]$picked.password)
    Write-Host "Copied password for '$($picked.name)' to clipboard cleanly (not printed)."
  }
} finally {
  $stdinPayload = ""
  $decryptedJson = ""
  $payload = $null
}
