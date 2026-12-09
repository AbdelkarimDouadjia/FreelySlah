# Multilingual embedding evaluation on a Windows PC, on the NVIDIA GPU when there is one.
#
#   powershell -ExecutionPolicy Bypass -File api\eval\embeddings\run-windows.ps1
#   powershell -ExecutionPolicy Bypass -File api\eval\embeddings\run-windows.ps1 -Models "BAAI/bge-m3"
#   powershell -ExecutionPolicy Bypass -File api\eval\embeddings\run-windows.ps1 -Cpu
#
# Needs: Node.js 20+ and Python 3.10-3.12 (python.org installer, "py" launcher). The first run downloads
# PyTorch (about 2.5 GB with CUDA) and each model (1-2.5 GB) into your user profile; nothing is uploaded.
# Results: api\eval\results\embeddings-<model>-<condition>.json, and a summary table at the end.
param(
  [string[]]$Models = @("intfloat/multilingual-e5-large", "BAAI/bge-m3", "sentence-transformers/LaBSE"),
  [switch]$Cpu,
  [string]$Python = "3.11",
  [string]$CudaWheels = "cu124"
)
$ErrorActionPreference = "Stop"
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$api = Resolve-Path (Join-Path $here "..\..")
$venv = Join-Path $here ".venv"
$py = Join-Path $venv "Scripts\python.exe"

function Check($what) { if ($LASTEXITCODE -ne 0) { throw "$what failed (exit $LASTEXITCODE)" } }

if (-not (Get-Command node -ErrorAction SilentlyContinue)) { throw "Node.js is not installed (https://nodejs.org, LTS)." }
if (-not (Get-Command py -ErrorAction SilentlyContinue)) { throw "Python is not installed (https://www.python.org/downloads/, tick 'py launcher')." }

$gpu = $false
if (-not $Cpu -and (Get-Command nvidia-smi -ErrorAction SilentlyContinue)) {
  $name = (& nvidia-smi --query-gpu=name,driver_version,memory.total --format=csv,noheader) 2>$null
  if ($LASTEXITCODE -eq 0 -and $name) { $gpu = $true; Write-Host "GPU: $name" }
}
if (-not $gpu) { Write-Host "No NVIDIA GPU in use: running on the CPU (slower, same results)." }

if (-not (Test-Path $py)) {
  Write-Host "Creating a Python environment in $venv"
  & py "-$Python" -m venv $venv; Check "python -m venv (is Python $Python installed? try -Python 3.12)"
}
& $py -m pip install --upgrade pip --quiet; Check "pip upgrade"
$hasTorch = (& $py -c "import importlib.util,sys; sys.exit(0 if importlib.util.find_spec('torch') else 1)"; $LASTEXITCODE -eq 0)
if (-not $hasTorch) {
  if ($gpu) {
    Write-Host "Installing PyTorch with CUDA ($CudaWheels)"
    & $py -m pip install torch --index-url "https://download.pytorch.org/whl/$CudaWheels"; Check "PyTorch (CUDA) install"
  } else {
    & $py -m pip install torch --index-url "https://download.pytorch.org/whl/cpu"; Check "PyTorch (CPU) install"
  }
}
& $py -m pip install -r (Join-Path $here "requirements.txt") --quiet; Check "sentence-transformers install"
if ($gpu) {
  & $py -c "import torch,sys; print('CUDA available:', torch.cuda.is_available()); sys.exit(0 if torch.cuda.is_available() else 1)"
  if ($LASTEXITCODE -ne 0) { Write-Warning "PyTorch can't use the GPU (driver too old for $CudaWheels? try -CudaWheels cu121). Continuing on the CPU." }
}

Push-Location $api
try {
  & node eval/embeddings/export-texts.js; Check "export-texts"
  $summary = @()
  foreach ($m in $Models) {
    $slug = ($m.ToLower() -replace "[^a-z0-9]+", "-").Trim("-")
    $vectors = "eval/embeddings/vectors-$slug.json"
    $args = @("eval/embeddings/embed.py", "--model", $m, "--out", $vectors)
    if ($Cpu) { $args += "--cpu" }
    & $py @args; Check "embed.py $m"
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
      }
    }
  }
  Write-Host "`nTest-split nDCG@10 (weights chosen on dev; results in api\eval\results):"
  $summary | Format-Table -AutoSize
  Write-Host "These are on the seed dataset written by the system's authors: see docs/EMBEDDINGS.md before quoting them."
} finally { Pop-Location }
