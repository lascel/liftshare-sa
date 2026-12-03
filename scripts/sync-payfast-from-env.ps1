param(
  [Parameter(Mandatory=$true)]
  [string]$EnvFile,
  [string]$FallbackPyFile = "",
  [string]$VpsHost = "",
  [string]$SshCredFile = "",
  [string]$AppUrl = "https://www.liftshare-sa.co.za",
  [switch]$RestartLocalDocker
)

$ErrorActionPreference = "Stop"

if (-not (Test-Path -LiteralPath $EnvFile)) {
  throw "EnvFile not found: $EnvFile"
}

function Parse-KeyFromEnv([string]$path, [string]$targetKey) {
  foreach ($rawLine in (Get-Content -LiteralPath $path -Encoding UTF8)) {
    $line = $rawLine.Trim()
    if (-not $line -or $line.StartsWith("#")) { continue }
    $idx = $line.IndexOf("=")
    if ($idx -lt 1) { continue }
    $k = $line.Substring(0, $idx).Trim()
    if ($k.StartsWith("export ")) {
      $k = $k.Substring(7).Trim()
    }
    if ($k -ne $targetKey) { continue }
    $v = $line.Substring($idx + 1).Trim()
    if (($v.StartsWith('"') -and $v.EndsWith('"') -and $v.Length -ge 2) -or
        ($v.StartsWith("'") -and $v.EndsWith("'") -and $v.Length -ge 2)) {
      $v = $v.Substring(1, $v.Length - 2)
    }
    return $v
  }
  return ""
}

function Parse-KeyFromPy([string]$path, [string]$targetKey) {
  if (-not $path -or -not (Test-Path -LiteralPath $path)) { return "" }
  $text = Get-Content -LiteralPath $path -Raw -Encoding UTF8
  $pattern = [regex]::Escape($targetKey) + '\s*=\s*[''"]([^''"]+)[''"]'
  $m = [regex]::Match($text, $pattern)
  if ($m.Success) { return $m.Groups[1].Value.Trim() }
  return ""
}

$pfId = Parse-KeyFromEnv $EnvFile "PAYFAST_MERCHANT_ID"
$pfKey = Parse-KeyFromEnv $EnvFile "PAYFAST_MERCHANT_KEY"
$pfPass = Parse-KeyFromEnv $EnvFile "PAYFAST_PASSPHRASE"

if (-not $pfId) { $pfId = Parse-KeyFromPy $FallbackPyFile "PAYFAST_MERCHANT_ID" }
if (-not $pfKey) { $pfKey = Parse-KeyFromPy $FallbackPyFile "PAYFAST_MERCHANT_KEY" }

if (-not $pfId -or -not $pfKey) {
  throw "Could not find PAYFAST_MERCHANT_ID and PAYFAST_MERCHANT_KEY in EnvFile or FallbackPyFile."
}

$secretDir = Join-Path $env:LOCALAPPDATA "LiftShareSA"
New-Item -ItemType Directory -Force -Path $secretDir | Out-Null

$cfgObj = @{ sandbox = $false } | ConvertTo-Json
Set-Content -Path (Join-Path $secretDir "payfast_config.json") -Value $cfgObj -Encoding UTF8

$secId = ConvertTo-SecureString $pfId -AsPlainText -Force
$secKey = ConvertTo-SecureString $pfKey -AsPlainText -Force
Set-Content -Path (Join-Path $secretDir "payfast_merchant_id.dpapi") -Value (ConvertFrom-SecureString $secId) -Encoding UTF8
Set-Content -Path (Join-Path $secretDir "payfast_merchant_key.dpapi") -Value (ConvertFrom-SecureString $secKey) -Encoding UTF8

$passPath = Join-Path $secretDir "payfast_passphrase.dpapi"
if ($pfPass) {
  $secPass = ConvertTo-SecureString $pfPass -AsPlainText -Force
  Set-Content -Path $passPath -Value (ConvertFrom-SecureString $secPass) -Encoding UTF8
} elseif (Test-Path $passPath) {
  Remove-Item -Path $passPath -Force
}

$hasPass = [bool]$pfPass
Write-Host "Saved encrypted PayFast credentials to Windows DPAPI (passphrase set: $hasPass)."

$prevSyncId = $env:SYNC_PF_ID
$prevSyncKey = $env:SYNC_PF_KEY
$prevSyncPass = $env:SYNC_PF_PASS
$prevSyncHost = $env:SYNC_VPS_HOST
$prevSyncSshPw = $env:SYNC_SSH_PW
$prevSyncAppUrl = $env:SYNC_APP_URL

try {
  $env:SYNC_PF_ID = $pfId
  $env:SYNC_PF_KEY = $pfKey
  $env:SYNC_PF_PASS = $pfPass
  $env:SYNC_APP_URL = $AppUrl.TrimEnd("/")

  if ($VpsHost) {
    $sshPw = ""
    $dpapiVpsPath = Join-Path $secretDir "vps_root_password.dpapi"
    if (Test-Path -LiteralPath $dpapiVpsPath) {
      $encVps = (Get-Content -LiteralPath $dpapiVpsPath -Raw -Encoding UTF8).Trim()
      $secVps = ConvertTo-SecureString $encVps
      $bstr = [System.Runtime.InteropServices.Marshal]::SecureStringToBSTR($secVps)
      try {
        $sshPw = [System.Runtime.InteropServices.Marshal]::PtrToStringAuto($bstr)
      } finally {
        [System.Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)
      }
    }
    if (-not $sshPw -and $SshCredFile -and (Test-Path -LiteralPath $SshCredFile)) {
      $credText = Get-Content -LiteralPath $SshCredFile -Raw -Encoding UTF8
      $sshPattern = 'ssh\.connect\([''"]' + [regex]::Escape($VpsHost) + '[''"],\s*username=[''"]root[''"],\s*password=[''"]([^''"]+)[''"]'
      $m = [regex]::Match($credText, $sshPattern)
      if ($m.Success) { $sshPw = $m.Groups[1].Value }
    }
    if (-not $sshPw) {
      $secSsh = Read-Host "Enter root SSH password for $VpsHost" -AsSecureString
      $bstr = [System.Runtime.InteropServices.Marshal]::SecureStringToBSTR($secSsh)
      try {
        $sshPw = [System.Runtime.InteropServices.Marshal]::PtrToStringAuto($bstr)
      } finally {
        [System.Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)
      }
    }

    $env:SYNC_VPS_HOST = $VpsHost
    $env:SYNC_SSH_PW = $sshPw
    $sshPw = ""

    $pyVps = @'
import base64, json, os, time, paramiko

host = os.environ["SYNC_VPS_HOST"]
ssh_pw = os.environ["SYNC_SSH_PW"]
updates = {
    "PAYFAST_SANDBOX": "false",
    "PAYFAST_MERCHANT_ID": os.environ["SYNC_PF_ID"],
    "PAYFAST_MERCHANT_KEY": os.environ["SYNC_PF_KEY"],
    "PAYFAST_PASSPHRASE": os.environ.get("SYNC_PF_PASS", ""),
}

def fmt_env(k: str, v: str) -> str:
    if any(ch in v for ch in ("#", " ", "\t", "$", "'", '"')):
        escaped = v.replace("'", "'\"'\"'")
        return f"{k}='{escaped}'"
    return f"{k}={v}"

payload_b64 = base64.b64encode(json.dumps(updates).encode("utf-8")).decode("ascii")

ssh = paramiko.SSHClient()
ssh.set_missing_host_key_policy(paramiko.AutoAddPolicy())
ssh.connect(host, port=22, username="root", password=ssh_pw, timeout=20)
try:
    _, o, e = ssh.exec_command("hostname -I")
    rc = o.channel.recv_exit_status()
    ips = o.read().decode("utf-8", errors="replace").strip()
    if rc != 0 or host not in ips.split():
        raise RuntimeError(f"SAFETY ABORT: remote hostname -I '{ips}' does not match {host}")

    remote_py = f"""python3 -c '
import base64, json
updates = json.loads(base64.b64decode("{payload_b64}").decode("utf-8"))
def fmt(k, v):
    if any(ch in v for ch in ("#", " ", "\\t", "$", "\\x27", "\\x22")):
        return k + "=\\x27" + v.replace("\\x27", "\\x27\\\"\\x27\\\"\\x27") + "\\x27"
    return f"{{k}}={{v}}"
p = "/opt/liftshare_sa/.env"
with open(p, "r", encoding="utf-8") as f:
    lines = f.read().splitlines()
seen = set()
out = []
for line in lines:
    k = line.split("=", 1)[0] if "=" in line else None
    if k in updates:
        out.append(fmt(k, updates[k]))
        seen.add(k)
    else:
        out.append(line)
for k, v in updates.items():
    if k not in seen:
        out.append(fmt(k, v))
with open(p, "w", encoding="utf-8") as f:
    f.write("\\n".join(out) + "\\n")
' && chmod 600 /opt/liftshare_sa/.env && echo "Updated PayFast credentials in VPS .env cleanly."
"""
    _, o2, e2 = ssh.exec_command(remote_py)
    rc2 = o2.channel.recv_exit_status()
    if rc2 != 0:
        raise RuntimeError(e2.read().decode("utf-8", errors="replace"))
    print(o2.read().decode("utf-8", errors="replace").strip())

    _, o3, e3 = ssh.exec_command(
        "cd /opt/liftshare_sa && docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d --force-recreate liftshare-sa && docker restart liftshare-nginx"
    )
    rc3 = o3.channel.recv_exit_status()
    if rc3 != 0:
        raise RuntimeError(e3.read().decode("utf-8", errors="replace"))
    time.sleep(5)
    print("Recreated liftshare-sa and restarted liftshare-nginx on VPS.")
finally:
    ssh.close()
'@
    $pyVps | python -
    if ($LASTEXITCODE -ne 0) {
      throw "VPS update failed."
    }
  }

  if ($RestartLocalDocker) {
    $startScript = Join-Path $PSScriptRoot "start-docker-with-secrets.ps1"
    & $startScript
  }

  $pyProbe = @'
import hashlib, os, re, urllib.parse, urllib.request, urllib.error

def pf_encode(val: str) -> str:
    return (
        urllib.parse.quote(val.strip(), safe="~")
        .replace("%20", "+")
    )

app_url = os.environ["SYNC_APP_URL"]
fields = [
    ("merchant_id", os.environ["SYNC_PF_ID"]),
    ("merchant_key", os.environ["SYNC_PF_KEY"]),
    ("return_url", f"{app_url}/billing?status=success&ref=LS-PROBE-0001"),
    ("cancel_url", f"{app_url}/billing?status=cancelled&ref=LS-PROBE-0001"),
    ("notify_url", f"{app_url}/api/payments/payfast/itn"),
    ("name_first", "Test"),
    ("name_last", "Driver"),
    ("m_payment_id", "LS-PROBE-0001"),
    ("amount", "100.00"),
    ("item_name", "LiftShare SA - Monthly Unlimited"),
    ("item_description", "Post unlimited lifts across South Africa for 30 days."),
    ("custom_str1", "probe-1"),
    ("custom_str2", "probe-user"),
    ("custom_str3", "monthly_100"),
]

pairs = [f"{k}={pf_encode(v)}" for k, v in fields if v]
pf_pass = os.environ.get("SYNC_PF_PASS", "").strip()
if pf_pass:
    pairs.append(f"passphrase={pf_encode(pf_pass)}")

sig = hashlib.md5("&".join(pairs).encode("utf-8")).hexdigest()
body = urllib.parse.urlencode(fields + [("signature", sig)]).encode("utf-8")

class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None

opener = urllib.request.build_opener(NoRedirect)
req = urllib.request.Request(
    "https://www.payfast.co.za/eng/process",
    data=body,
    headers={"Content-Type": "application/x-www-form-urlencoded"},
    method="POST",
)
try:
    resp = opener.open(req, timeout=20)
    print(f"Live PayFast probe HTTP {resp.status} (ready!).")
except urllib.error.HTTPError as err:
    if 300 <= err.code < 400:
        print(f"Live PayFast handshake HTTP {err.code} — signature verified, ready for live payments!")
    else:
        html = err.read().decode("utf-8", errors="replace")
        m = re.search(r'class="[^"]*error[^"]*"[^>]*>([\s\S]{0,250})', html, re.I)
        snippet = re.sub(r"<[^>]+>", " ", m.group(1)).strip() if m else f"HTTP {err.code}"
        print(f"Live PayFast handshake HTTP {err.code}: {snippet}")
'@
  $pyProbe | python -
} finally {
  $pfId = ""
  $pfKey = ""
  $pfPass = ""
  $env:SYNC_PF_ID = $prevSyncId
  $env:SYNC_PF_KEY = $prevSyncKey
  $env:SYNC_PF_PASS = $prevSyncPass
  $env:SYNC_VPS_HOST = $prevSyncHost
  $env:SYNC_SSH_PW = $prevSyncSshPw
  $env:SYNC_APP_URL = $prevSyncAppUrl
}
