param(
  [string]$OutputPath = ""
)

$ErrorActionPreference = "Stop"

$secretDir = Join-Path $env:LOCALAPPDATA "LiftShareSA"
if (-not (Test-Path -LiteralPath $secretDir)) {
  throw "DPAPI secret directory not found: $secretDir"
}

$dpapiFiles = Get-ChildItem -LiteralPath $secretDir -Filter "vps_*.dpapi" | Sort-Object Name
if (-not $dpapiFiles -or $dpapiFiles.Count -eq 0) {
  throw "No vps_*.dpapi files found in $secretDir"
}

if (-not $OutputPath) {
  $desktop = [Environment]::GetFolderPath("Desktop")
  if (-not $desktop) { $desktop = $env:USERPROFILE }
  $OutputPath = Join-Path $desktop "LiftShare_VPS_Vault_Encrypted.html"
}

function Unprotect-DpapiFile([string]$path) {
  $enc = (Get-Content -LiteralPath $path -Raw -Encoding UTF8).Trim()
  $sec = ConvertTo-SecureString $enc
  $bstr = [System.Runtime.InteropServices.Marshal]::SecureStringToBSTR($sec)
  try {
    return [System.Runtime.InteropServices.Marshal]::PtrToStringAuto($bstr)
  } finally {
    [System.Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)
  }
}

function Read-PlainFromSecurePrompt([string]$promptText) {
  $sec = Read-Host $promptText -AsSecureString
  $bstr = [System.Runtime.InteropServices.Marshal]::SecureStringToBSTR($sec)
  try {
    return [System.Runtime.InteropServices.Marshal]::PtrToStringAuto($bstr)
  } finally {
    [System.Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)
  }
}

function Resolve-EntryMetadata([string]$fileName) {
  if ($fileName -eq "vps_root_password.dpapi") {
    return @{ id = "liftshare"; name = "LiftShare SA Primary VPS"; host = "Primary VPS (DPAPI)" }
  }
  if ($fileName -match '^vps_(\d+)_(\d+)_(\d+)_(\d+)_root\.dpapi$') {
    $ip = "$($Matches[1]).$($Matches[2]).$($Matches[3]).$($Matches[4])"
    return @{ id = ($ip -replace '\.', '-'); name = "VPS $ip"; host = $ip }
  }
  $stem = [System.IO.Path]::GetFileNameWithoutExtension($fileName)
  return @{ id = $stem; name = $stem; host = $stem }
}

$entries = @()
$pass1 = ""
$pass2 = ""
$inputJson = ""

try {
  foreach ($f in $dpapiFiles) {
    $meta = Resolve-EntryMetadata $f.Name
    $pw = Unprotect-DpapiFile $f.FullName
    $entries += [ordered]@{
      id        = $meta.id
      name      = $meta.name
      host      = $meta.host
      username  = "root"
      dpapiFile = $f.Name
      password  = $pw
    }
    $pw = ""
  }

  $pass1 = Read-PlainFromSecurePrompt "Create master passphrase for encrypted vault (min 10 chars)"
  if ($pass1.Length -lt 10) {
    throw "Master passphrase must be at least 10 characters long."
  }
  $pass2 = Read-PlainFromSecurePrompt "Confirm master passphrase"
  if ($pass1 -cne $pass2) {
    throw "Passphrases do not match."
  }
  $pass2 = ""

  $payloadObj = [ordered]@{
    version   = 1
    createdAt = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")
    servers   = $entries
  }
  $inputObj = [ordered]@{
    passphrase = $pass1
    payload    = $payloadObj
  }
  $inputJson = $inputObj | ConvertTo-Json -Depth 6 -Compress
  $pass1 = ""
  $entries = @()

  $pyEncrypt = @'
import base64, datetime, json, os, sys
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.pbkdf2 import PBKDF2HMAC

data = json.load(sys.stdin)
passphrase = data["passphrase"].encode("utf-8")
plaintext = json.dumps(data["payload"], separators=(",", ":")).encode("utf-8")

salt = os.urandom(16)
iv = os.urandom(12)
iterations = 600000

kdf = PBKDF2HMAC(algorithm=hashes.SHA256(), length=32, salt=salt, iterations=iterations)
key = kdf.derive(passphrase)
ciphertext = AESGCM(key).encrypt(iv, plaintext, None)

envelope = {
    "version": 1,
    "kdf": "PBKDF2-SHA256",
    "iterations": iterations,
    "cipher": "AES-256-GCM",
    "createdAt": data["payload"]["createdAt"],
    "salt": base64.b64encode(salt).decode("ascii"),
    "iv": base64.b64encode(iv).decode("ascii"),
    "ciphertext": base64.b64encode(ciphertext).decode("ascii"),
}
print(json.dumps(envelope, separators=(",", ":")))
'@

  $pyB64 = [Convert]::ToBase64String([System.Text.Encoding]::UTF8.GetBytes($pyEncrypt))
  $envelopeJson = $inputJson | python -c "import base64; exec(base64.b64decode('$pyB64').decode('utf-8'))"
  if ($LASTEXITCODE -ne 0 -or -not $envelopeJson) {
    throw "Failed to encrypt vault with Python cryptography."
  }
  $inputJson = ""

  $html = @'
<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>LiftShare SA — Encrypted VPS Vault</title>
  <style>
    :root { color-scheme: dark; }
    * { box-sizing: border-box; }
    body {
      margin: 0; font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif;
      background: #090d0b; color: #e4e7e5; min-height: 100vh;
      display: flex; align-items: center; justify-content: center; padding: 20px;
    }
    .card {
      width: 100%; max-width: 560px; background: #111915;
      border: 1px solid #22352c; border-radius: 18px; padding: 24px;
      box-shadow: 0 20px 50px rgba(0, 0, 0, 0.45);
    }
    h1 { margin: 0 0 6px; font-size: 20px; color: #ecfdf5; }
    .sub { font-size: 13px; color: #9ca3af; margin-bottom: 18px; line-height: 1.45; }
    .badge {
      display: inline-block; font-size: 11px; font-weight: 700; letter-spacing: .04em;
      padding: 4px 10px; border-radius: 999px; background: #064e3b; color: #a7f3d0;
      margin-bottom: 12px;
    }
    label { display: block; font-size: 12px; font-weight: 600; color: #a7f3d0; margin-bottom: 6px; }
    input[type="password"], input[type="text"] {
      width: 100%; padding: 11px 12px; border-radius: 10px;
      border: 1px solid #2a4136; background: #090d0b; color: #fff; font-size: 14px;
    }
    .row { display: flex; gap: 10px; margin-top: 12px; flex-wrap: wrap; }
    button {
      cursor: pointer; border: 0; border-radius: 10px; padding: 10px 16px;
      font-size: 13px; font-weight: 700; background: #059669; color: #fff;
    }
    button:hover { background: #047857; }
    button.secondary { background: #1f2937; color: #e5e7eb; border: 1px solid #374151; }
    button.secondary:hover { background: #374151; }
    .err {
      margin-top: 12px; padding: 10px 12px; border-radius: 10px; font-size: 13px;
      background: #3b1219; border: 1px solid #7f1d1d; color: #fecaca; display: none;
    }
    .note {
      margin-top: 16px; font-size: 11px; color: #9ca3af; line-height: 1.5;
      border-top: 1px solid #1f2d26; padding-top: 12px;
    }
    .server {
      background: #0b110e; border: 1px solid #203229; border-radius: 12px;
      padding: 14px; margin-top: 12px;
    }
    .server-head { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
    .server-title { font-weight: 700; font-size: 14px; color: #ecfdf5; }
    .server-meta { font-size: 12px; color: #9ca3af; margin-top: 2px; }
    .pw-box {
      margin-top: 10px; font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 13px; background: #050806; border: 1px solid #1c2c24;
      border-radius: 8px; padding: 8px 10px; word-break: break-all; color: #d1fae5;
    }
    .hidden { display: none; }
    code { color: #a7f3d0; }
  </style>
</head>
<body>
  <main class="card">
    <span class="badge">AES-256-GCM · PBKDF2-SHA256 (600,000)</span>
    <h1>Encrypted VPS Root Vault</h1>
    <p class="sub">
      Offline, zero-network encrypted backup. Enter your master passphrase to unlock your
      rotated server credentials locally in your browser.
    </p>

    <div id="unlock-view">
      <label for="master-pass">Master Passphrase</label>
      <input id="master-pass" type="password" autocomplete="off" placeholder="Enter your master passphrase..." />
      <div class="row">
        <button id="unlock-btn" type="button">Unlock Vault</button>
      </div>
      <div id="err-box" class="err"></div>
    </div>

    <div id="vault-view" class="hidden">
      <div class="row" style="justify-content: space-between; align-items: center; margin-top: 0;">
        <span id="vault-meta" class="sub" style="margin: 0;"></span>
        <button id="lock-btn" type="button" class="secondary">Lock Vault</button>
      </div>
      <div id="servers-list"></div>
    </div>

    <p class="note">
      <strong>Mobile / Viewer Tip:</strong> If you open this file inside a limited in-app viewer
      (such as Gmail's preview) without Web Crypto support, download the file first and open it in
      Chrome/Safari/Edge, or unlock &amp; restore it on Windows using
      <code>.\scripts\unlock-vps-vault.ps1</code>.
    </p>
  </main>

  <script id="vault-data" type="application/json">__ENVELOPE_JSON__</script>
  <script>
    const b64ToBytes = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    const unlockView = document.getElementById("unlock-view");
    const vaultView = document.getElementById("vault-view");
    const errBox = document.getElementById("err-box");
    const serversList = document.getElementById("servers-list");
    const vaultMeta = document.getElementById("vault-meta");
    const passInput = document.getElementById("master-pass");
    const unlockBtn = document.getElementById("unlock-btn");
    const lockBtn = document.getElementById("lock-btn");

    function showErr(msg) {
      errBox.textContent = msg;
      errBox.style.display = "block";
    }

    function lockVault() {
      serversList.innerHTML = "";
      passInput.value = "";
      vaultView.classList.add("hidden");
      unlockView.classList.remove("hidden");
      errBox.style.display = "none";
    }

    async function unlockVault() {
      errBox.style.display = "none";
      if (!window.crypto || !window.crypto.subtle) {
        showErr("Browser Web Crypto API is unavailable in this viewer. Open in Chrome/Edge or use scripts/unlock-vps-vault.ps1.");
        return;
      }
      const pass = passInput.value;
      if (!pass) { showErr("Please enter your master passphrase."); return; }
      try {
        unlockBtn.disabled = true;
        unlockBtn.textContent = "Deriving key...";
        const env = JSON.parse(document.getElementById("vault-data").textContent);
        const keyMaterial = await crypto.subtle.importKey(
          "raw", new TextEncoder().encode(pass), "PBKDF2", false, ["deriveKey"]
        );
        const aesKey = await crypto.subtle.deriveKey(
          { name: "PBKDF2", salt: b64ToBytes(env.salt), iterations: env.iterations, hash: "SHA-256" },
          keyMaterial,
          { name: "AES-GCM", length: 256 },
          false,
          ["decrypt"]
        );
        const plainBuf = await crypto.subtle.decrypt(
          { name: "AES-GCM", iv: b64ToBytes(env.iv) },
          aesKey,
          b64ToBytes(env.ciphertext)
        );
        const payload = JSON.parse(new TextDecoder().decode(plainBuf));
        passInput.value = "";
        renderServers(payload);
      } catch (e) {
        showErr("Incorrect master passphrase or corrupted vault data.");
      } finally {
        unlockBtn.disabled = false;
        unlockBtn.textContent = "Unlock Vault";
      }
    }

    function renderServers(payload) {
      serversList.innerHTML = "";
      vaultMeta.textContent = "Exported: " + (payload.createdAt || "unknown");
      for (const s of (payload.servers || [])) {
        const box = document.createElement("div");
        box.className = "server";
        let revealed = false;
        const masked = "\u2022".repeat(24);

        box.innerHTML = `
          <div class="server-head">
            <div>
              <div class="server-title"></div>
              <div class="server-meta"></div>
            </div>
            <div class="row" style="margin-top:0;">
              <button type="button" class="secondary toggle-btn">Show</button>
              <button type="button" class="copy-btn">Copy</button>
            </div>
          </div>
          <div class="pw-box"></div>
        `;
        box.querySelector(".server-title").textContent = s.name;
        box.querySelector(".server-meta").textContent = s.host + " · user: " + (s.username || "root");
        const pwEl = box.querySelector(".pw-box");
        pwEl.textContent = masked;

        box.querySelector(".toggle-btn").addEventListener("click", (ev) => {
          revealed = !revealed;
          pwEl.textContent = revealed ? s.password : masked;
          ev.target.textContent = revealed ? "Hide" : "Show";
        });
        box.querySelector(".copy-btn").addEventListener("click", async (ev) => {
          try {
            await navigator.clipboard.writeText(s.password);
            ev.target.textContent = "Copied!";
            setTimeout(() => { ev.target.textContent = "Copy"; }, 2000);
          } catch {
            revealed = true;
            pwEl.textContent = s.password;
          }
        });
        serversList.appendChild(box);
      }
      unlockView.classList.add("hidden");
      vaultView.classList.remove("hidden");
    }

    unlockBtn.addEventListener("click", unlockVault);
    lockBtn.addEventListener("click", lockVault);
    passInput.addEventListener("keydown", (e) => { if (e.key === "Enter") unlockVault(); });
  </script>
</body>
</html>
'@

  $safeEnvelope = $envelopeJson.Trim().Replace("</script", "<\/script")
  $finalHtml = $html.Replace("__ENVELOPE_JSON__", $safeEnvelope)
  $parentDir = Split-Path -Parent $OutputPath
  if ($parentDir) { New-Item -ItemType Directory -Force -Path $parentDir | Out-Null }
  [System.IO.File]::WriteAllText($OutputPath, $finalHtml, [System.Text.UTF8Encoding]::new($false))
  Write-Host "Encrypted vault saved cleanly to $OutputPath (AES-256-GCM, 600,000 PBKDF2-SHA256 iterations; $($payloadObj.servers.Count) servers)."
} finally {
  $pass1 = ""
  $pass2 = ""
  $inputJson = ""
  $entries = @()
}
