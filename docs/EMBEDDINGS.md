# Multilingual embeddings: running the evaluation on your own computer

The production ranking (`hybrid`) uses BM25 plus a hand-written multilingual lexicon to connect, for example, "سباك", "plombier", "plumber" and "plombi". A multilingual embedding model might do the same without the lexicon, or catch what it misses. It was measured on 13 December 2026 with three real models on a CPU: the results are in [AI_EVALUATION.md](AI_EVALUATION.md#embeddings-three-real-models-on-a-cpu) and the production ranking did not change. No paid embedding API is used, and the kit has not been run on a GPU yet.

This kit runs the comparison on a Windows PC, on its NVIDIA GPU when there is one. Nothing is uploaded: the model is downloaded once and runs locally.

## Run it

Needs:
- Node.js 22 or later;
- Python 3.10 to 3.12 from python.org (with the `py` launcher);
- disk space: about 3 GB for PyTorch with CUDA, plus 1–2.5 GB per model;
- for the GPU: a recent NVIDIA driver, and `nvidia-smi` must work in a terminal. An **RTX 50-series card** (Blackwell, for example an RTX 5060, compute capability 12.0) needs a driver from the 570 series or newer and PyTorch built for CUDA 12.8 or later (the `cu128` wheels). Older PyTorch builds install without error but can't run on these cards ("no kernel image is available for execution on the device").

From the repository folder (on `develop`):

```bash
powershell -ExecutionPolicy Bypass -File api\eval\embeddings\run-windows.ps1
```

The script:
1. reads the GPU's name, driver, memory and compute capability (`nvidia-smi`). For compute capability 10 or more (Blackwell) it uses at least the `cu128` wheels and warns about a driver older than 570;
2. creates a Python environment in `api\eval\embeddings\.venv`, and installs PyTorch (the CUDA build when there is a GPU; `cu128` by default) and sentence-transformers;
3. runs `gpu_check.py`, which decides whether this PyTorch can really use this GPU:
   - it checks that PyTorch is a CUDA build, sees the GPU, was built for a recent enough CUDA for the card's architecture, and contains kernels for it (`torch.cuda.get_arch_list()`);
   - then a **real computation**: a 512×512 matrix product on the GPU compared with the CPU (and a half-precision one);
   - its verdict and the versions are saved in `api\eval\results\embeddings-environment.json`;
   - an install that can't use the card (for example a `cu124` build on an RTX 5060) stops the run with what to do. `-Reinstall` removes it and installs the `cu128` build. A failed computation also stops the run. A machine where PyTorch simply sees no GPU continues on the CPU, with a warning;
4. writes the texts to encode (`export-texts.js`): the 24 briefs and 61 profiles of `matching.v1-seed`, exactly as the evaluation builds them;
5. encodes them with each model (`embed.py`), in batches (32 by default, halved automatically if the GPU runs out of memory), in half precision on the GPU and full precision on the CPU. The vectors are kept in `api\eval\embeddings\vectors-<model>.json`, together with a `run` record:
   - precision and final batch size;
   - model load time, encoding time, milliseconds per text and texts per second;
   - peak GPU memory, and the GPU's name, compute capability, memory and cuDNN version;
   - the PyTorch, CUDA and sentence-transformers versions (as before);
6. runs the evaluation twice per model: briefs as labelled, and with the category removed. It adds two systems to the usual four:
   - `embedding`: cosine similarity alone;
   - `hybrid+emb`: the production hybrid plus the similarity scaled to 0–1 per brief, times a weight chosen on the dev split only, from 0, 1, 2, 3, 4, 6, 8 and 12. A weight of 0 means the model added nothing on dev, and `hybrid+emb` is then the hybrid unchanged.
7. saves `api\eval\results\embeddings-<model>-<condition>.json` and prints the test-split nDCG@10, with the precision, milliseconds per text and peak memory.

Default models (all multilingual, Arabic and French included; none is trained on Darija specifically):

| Model | Size | Notes |
|---|---|---|
| `intfloat/multilingual-e5-large` | 560 M parameters | Needs `query: ` / `passage: ` prefixes (added by `embed.py`) |
| `BAAI/bge-m3` | 568 M | No prefixes; long inputs |
| `sentence-transformers/LaBSE` | 471 M | Trained for translation pairs; a cross-lingual reference |

Other options:
- `-Models "BAAI/bge-m3"` for one model; any sentence-transformers model name works.
- `-Cpu` to ignore the GPU. The results are the same, only slower.
- `-Reinstall` to replace an installed PyTorch that can't use the GPU (the check says when).
- `-CudaWheels cu126` (or another tag) to choose the PyTorch build for an older card or driver. On a Blackwell card anything older than `cu128` is overridden.
- `-Precision fp32` to encode in full precision on the GPU too (`auto`: fp16 on the GPU, fp32 on the CPU), and `-Batch 16` for smaller batches.
- `-Python 3.12` to use another Python version.

Each model takes a few seconds on a GPU for this dataset, and about a minute on a CPU. The downloads take the most time.

The same steps on any system:

```bash
cd api
node eval/embeddings/export-texts.js
python eval/embeddings/embed.py --model BAAI/bge-m3
node eval/run-matching.js --vectors eval/embeddings/vectors-baai-bge-m3.json
```

## How to read the result

- **The dataset is `matching.v1-seed`**, written by the system's authors, with relevance from rules (see [AI_EVALUATION.md](AI_EVALUATION.md)). An embedding that beats the lexicon here is a reason to label real data, not a result to quote. The lexicon was written with these briefs in view, so this dataset favours it.
- **Test split only.** The weight of `hybrid+emb` is chosen on dev. With 12 test briefs, differences of a few points are noise; the JSON has the per-brief scores and the bootstrap share against the baseline.
- **Darija.** None of these models was trained on Darija. Look at the per-language table (`byLang`) before drawing conclusions for Darija briefs, and above all at the independent set once it exists ([INDEPENDENT_EVALUATION.md](INDEPENDENT_EVALUATION.md)).
- **Production.** Nothing changes in production from these results. Using embeddings there needs:
  - a decision on where the model runs (a GPU server or a paid API);
  - the vectors stored in the seller index;
  - a measured gain on independent labels.

## Checks

- `api/tests/embeddings.test.js`:
  - vectors made for another dataset version, or missing a text, are refused (stale vectors would otherwise score zero without warning);
  - with vectors, both systems are evaluated and the weight is chosen from the grid.
  - `gpu_check.py`'s verdict for a described machine (`--assess`), no GPU needed. The cases:
    - an RTX 5060 with `cu128`: ok;
    - the same card with `cu124`: refused;
    - a build without `sm_120` kernels: refused;
    - a failed tensor test, a CPU build, no GPU visible, no PyTorch;
    - an older card on older wheels: ok.
- CI step "Embedding plumbing" also runs `gpu_check.py` on the runner (no PyTorch: "torch_missing") and parses `run-windows.ps1` with PowerShell. The parse check found a syntax error in the earlier version of the script, now fixed.
- Verified: a real run of the three default models with `-Cpu -Python 3.12` ([PHASE4.md](PHASE4.md#three-model-comparison-cpu-13-december-2026)). Not verified: a run on an RTX 50-series card; the first one's `embeddings-environment.json` will be the evidence.
- CI step "Embedding plumbing" runs the whole chain with `embed.py --fake`, a hashed bag of words that needs no model or download. It checks the files fit together; it says nothing about quality.
