# Multilingual embedding evaluation on a Windows PC, on the NVIDIA GPU when there is one.
#
#   powershell -ExecutionPolicy Bypass -File api\eval\embeddings\run-windows.ps1
#   powershell -ExecutionPolicy Bypass -File api\eval\embeddings\run-windows.ps1 -Models "BAAI/bge-m3"
#   powershell -ExecutionPolicy Bypass -File api\eval\embeddings\run-windows.ps1 -Reinstall   # replace a PyTorch that can't use the GPU
#   powershell -ExecutionPolicy Bypass -File api\eval\embeddings\run-windows.ps1 -Cpu
#
# Needs: Node.js 20+ and Python 3.10-3.12 (python.org installer, "py" launcher). The first run downloads
# PyTorch (about 3 GB with CUDA) and each model (1-2.5 GB) into your user profile; nothing is uploaded.
#
# GPUs: RTX 50-series cards (Blackwell, compute capability 12.0) only work with PyTorch built for CUDA
# 12.8 or later (the cu128 wheels) and an NVIDIA driver from the 570 series or newer. The script reads
# the card's compute capability, picks at least cu128 for it, and before using the GPU runs
# gpu_check.py: a real computation on the GPU compared with the CPU. An install that can't use the
# card is reported, and replaced when you pass -Reinstall.
#
# Results: api\eval\results\embeddings-<model>-<condition>.json, the machine check in
# api\eval\results\embeddings-environment.json, and a summary table at the end.
param(
  [string[]]$Models = @("intfloat/multilingual-e5-large", "BAAI/bge-m3", "sentence-transformers/LaBSE"),
  [switch]$Cpu,
  [switch]$Reinstall,
  [string]$Python = "3.11",
  [string]$CudaWheels = "cu128",
  [ValidateSet("auto", "fp16", "fp32")][string]$Precision = "auto",
  [int]$Batch = 32
)
$ErrorActionPreference = "Stop"
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$api = Resolve-Path (Join-Path $here "..\..")
$venv = Join-Path $here ".venv"
$py = Join-Path $venv "Scripts\python.exe"

function Check($what) { if ($LASTEXITCODE -ne 0) { throw "$what failed (exit $LASTEXITCODE)" } }
function WheelNumber($tag) { if ($tag -match "^cu(\d+)$") { return [int]$Matches[1] } return 0 }

if (-not (Get-Command node -ErrorAction SilentlyContinue)) { throw "Node.js is not installed (https://nodejs.org, LTS)." }
if (-not (Get-Command py -ErrorAction SilentlyContinue)) { throw "Python is not installed (https://www.python.org/downloads/, tick 'py launcher')." }

# --- The GPU, its driver and its architecture -------------------------------------------------------
$gpu = $false
$capMajor = 0
if (-not $Cpu -and (Get-Command nvidia-smi -ErrorAction SilentlyContinue)) {
  $line = (& nvidia-smi --query-gpu=name,driver_version,memory.total,compute_cap --format=csv,noheader) 2>$null | Select-Object -First 1
  if ($LASTEXITCODE -eq 0 -and $line) {
    $gpu = $true
    $parts = $line -split ",\s*"
    $driver = $parts[1]
    if ($parts.Count -ge 4 -and $parts[3] -match "^(\d+)\.(\d+)") { $capMajor = [int]$Matches[1] }
    Write-Host "GPU: $($parts[0]), driver $driver, $($parts[2]), compute capability $($parts[3])"
    if ($capMajor -ge 10) {
      # Blackwell (RTX 50-series is 12.0): CUDA 12.8 wheels at least, and a 570+ driver
      if ((WheelNumber $CudaWheels) -lt 128) {
        Write-Warning "This GPU needs PyTorch built for CUDA 12.8 or later; using cu128 instead of $CudaWheels."
        $CudaWheels = "cu128"
      }
      if ([int]($driver -split "\.")[0] -lt 570) {
        Write-Warning "Driver $driver is older than the 570 series that CUDA 12.8 needs. Update it (nvidia.com drivers) or run with -Cpu."
      }
    }
  }
}
if (-not $gpu) { Write-Host "No NVIDIA GPU in use: running on the CPU (slower, same results up to rounding)." }

# --- Python environment and PyTorch ---------------------------------------------------------------
if (-not (Test-Path $py)) {
  Write-Host "Creating a Python environment in $venv"
  & py "-$Python" -m venv $venv; Check "python -m venv (is Python $Python installed? try -Python 3.12)"
}
& $py -m pip install --upgrade pip --quiet; Check "pip upgrade"

function Install-Torch {
  if ($gpu) {
    Write-Host "Installing PyTorch for CUDA ($CudaWheels)"
    & $py -m pip install --upgrade torch --index-url "https://download.pytorch.org/whl/$CudaWheels"; Check "PyTorch ($CudaWheels) install"
  } else {
    & $py -m pip install --upgrade torch --index-url "https://download.pytorch.org/whl/cpu"; Check "PyTorch (CPU) install"
  }
}
& $py -c "import importlib.util,sys; sys.exit(0 if importlib.util.find_spec('torch') else 1)"
$hasTorch = ($LASTEXITCODE -eq 0)
if ($Reinstall -and $hasTorch) {
  Write-Host "Removing the installed PyTorch (-Reinstall)"
  & $py -m pip uninstall -y torch torchvision torchaudio; Check "PyTorch uninstall"
  $hasTorch = $false
}
if (-not $hasTorch) { Install-Torch }
& $py -m pip install -r (Join-Path $here "requirements.txt") --quiet; Check "sentence-transformers install"

# --- Can this PyTorch really compute on this GPU? -------------------------------------------------
$envFile = Join-Path $api "eval\results\embeddings-environment.json"
if ($gpu) {
  $check = & $py (Join-Path $here "gpu_check.py")
  $code = $LASTEXITCODE
  $info = ($check -join "`n") | ConvertFrom-Json
  [System.IO.File]::WriteAllText($envFile, ($check -join "`n") + "`n", (New-Object System.Text.UTF8Encoding $false))
  if ($code -eq 3 -and $Reinstall) {
    throw "Even a fresh PyTorch from $CudaWheels can't use this GPU: $($info.advice)"
  }
  if ($code -eq 3) {
    throw "The installed PyTorch ($($info.torch), CUDA $($info.cuda_build)) can't run on this GPU: $($info.advice)`nRun again with -Reinstall to replace it with the $CudaWheels build, or with -Cpu."
  }
  if ($code -eq 4) { throw "A test computation on the GPU failed: $($info.advice) Try -Reinstall, update the driver, or use -Cpu." }
  if ($code -ne 0) {
    Write-Warning "PyTorch can't use the GPU ($($info.verdict)): $($info.advice) Continuing on the CPU."
    $Cpu = $true
  } else {
    Write-Host "GPU check passed: PyTorch $($info.torch), CUDA $($info.cuda_build), $($info.device) (sm_$($info.capability -join '')), max error vs CPU $([math]::Round($info.tensor_test.max_abs_error_fp32, 6))"
  }
}

# --- Encode and evaluate --------------------------------------------------------------------------
Push-Location $api
try {
  & node eval/embeddings/export-texts.js; Check "export-texts"
  $summary = @()
  foreach ($m in $Models) {
    $slug = ($m.ToLower() -replace "[^a-z0-9]+", "-").Trim("-")
    $vectors = "eval/embeddings/vectors-$slug.json"
    $embedArgs = @("eval/embeddings/embed.py", "--model", $m, "--out", $vectors, "--batch", $Batch)
    if ($Cpu) {
      $embedArgs += "--cpu"
      if ($Precision -eq "fp16") { throw "fp16 needs the GPU; use -Precision auto or fp32 with -Cpu." }
      $embedArgs += @("--precision", "fp32")
    } else {
      $embedArgs += @("--precision", $Precision)
    }
    & $py @embedArgs; Check "embed.py $m"
    $run = (Get-Content $vectors -Raw | ConvertFrom-Json).run
    foreach ($cond in @("as-labelled", "no-category")) {
      $flag = @(); if ($cond -eq "no-category") { $flag = @("--no-category") }
      $out = "eval/results/embeddings-$slug-$cond.json"
      $json = & node eval/run-matching.js --vectors $vectors --json @flag; Check "run-matching $m $cond"
      [System.IO.File]::WriteAllText((Join-Path $api $out), ($json -join "`n") + "`n", (New-Object System.Text.UTF8Encoding $false))
      $r = ($json -join "`n") | ConvertFrom-Json
      $summary += [pscustomobject]@{
        model = $m; condition = $cond
        hybrid = [math]::Round($r.summary.hybrid.test.ndcg10, 3)
        embedding = [math]::Round($r.summary.embedding.test.ndcg10, 3)
        "hybrid+emb" = [math]::Round($r.summary.'hybrid+emb'.test.ndcg10, 3)
        weight = $r.embeddingWeight
        precision = $run.precision
        "ms/text" = $run.ms_per_text
        "peak MB" = $run.peak_gpu_memory_mb
      }
    }
  }
  Write-Host "`nTest-split nDCG@10 (weights chosen on dev; results in api\eval\results):"
  $summary | Format-Table -AutoSize
  Write-Host "These are on the seed dataset written by the system's authors: see docs/EMBEDDINGS.md before quoting them."
} finally { Pop-Location }
