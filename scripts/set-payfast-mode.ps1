param(
  [Parameter(Mandatory=$true)]
  [ValidateSet("sandbox", "live")]
  [string]$Mode,
  [string]$VpsHost = "",
  [string]$SshCredFile = "",
  [switch]$RestartLocalDocker
)

$ErrorActionPreference = "Stop"

$isSandbox = $Mode -eq "sandbox"
$secretDir = Join-Path $env:LOCALAPPDATA "LiftShareSA"
New-Item -ItemType Directory -Force -Path $secretDir | Out-Null

$cfgObj = @{ sandbox = $isSandbox } | ConvertTo-Json
Set-Content -Path (Join-Path $secretDir "payfast_config.json") -Value $cfgObj -Encoding UTF8
Write-Host "Updated local DPAPI payfast_config.json -> sandbox=$isSandbox (live .dpapi secrets preserved)."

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

  $prevHost = $env:PF_MODE_HOST
  $prevPw = $env:PF_MODE_PW
  $prevVal = $env:PF_MODE_SANDBOX
  try {
    $env:PF_MODE_HOST = $VpsHost
    $env:PF_MODE_PW = $sshPw
    $env:PF_MODE_SANDBOX = $(if ($isSandbox) { "true" } else { "false" })
    $sshPw = ""

    $pyVps = @'
import os, time, paramiko

host = os.environ["PF_MODE_HOST"]
ssh_pw = os.environ["PF_MODE_PW"]
sandbox_val = os.environ["PF_MODE_SANDBOX"]

ssh = paramiko.SSHClient()
ssh.set_missing_host_key_policy(paramiko.AutoAddPolicy())
ssh.connect(host, port=22, username="root", password=ssh_pw, timeout=20)
try:
    _, o, _ = ssh.exec_command("hostname -I")
    rc = o.channel.recv_exit_status()
    ips = o.read().decode("utf-8", errors="replace").strip()
    if rc != 0 or host not in ips.split():
        raise RuntimeError(f"SAFETY ABORT: hostname -I '{ips}' does not match {host}")

    remote_py = f"""python3 -c '
p = "/opt/liftshare_sa/.env"
with open(p, "r", encoding="utf-8") as f:
    lines = f.read().splitlines()
out = []
found = False
for line in lines:
    if line.startswith("PAYFAST_SANDBOX="):
        out.append("PAYFAST_SANDBOX={sandbox_val}")
        found = True
    else:
        out.append(line)
if not found:
    out.append("PAYFAST_SANDBOX={sandbox_val}")
with open(p, "w", encoding="utf-8") as f:
    f.write("\\n".join(out) + "\\n")
' && chmod 600 /opt/liftshare_sa/.env && echo "Updated PAYFAST_SANDBOX={sandbox_val} on VPS (real credentials preserved).\""""
    _, o2, e2 = ssh.exec_command(remote_py)
    if o2.channel.recv_exit_status() != 0:
        raise RuntimeError(e2.read().decode("utf-8", errors="replace"))
    print(o2.read().decode("utf-8", errors="replace").strip())

    _, o3, e3 = ssh.exec_command(
        "cd /opt/liftshare_sa && docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d --force-recreate liftshare-sa && docker restart liftshare-nginx"
    )
    if o3.channel.recv_exit_status() != 0:
        raise RuntimeError(e3.read().decode("utf-8", errors="replace"))
    time.sleep(5)
    print("Recreated liftshare-sa and restarted liftshare-nginx on VPS.")
finally:
    ssh.close()
'@
    $pyVps | python -
    if ($LASTEXITCODE -ne 0) { throw "VPS mode update failed." }
  } finally {
    $env:PF_MODE_HOST = $prevHost
    $env:PF_MODE_PW = $prevPw
    $env:PF_MODE_SANDBOX = $prevVal
  }
}

if ($RestartLocalDocker) {
  $startScript = Join-Path $PSScriptRoot "start-docker-with-secrets.ps1"
  & $startScript
}
