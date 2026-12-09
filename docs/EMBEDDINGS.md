# Multilingual embeddings: running the evaluation on your own computer

The production ranking (`hybrid`) uses BM25 plus a hand-written multilingual lexicon to connect, for example, "سباك", "plombier", "plumber" and "plombi". A multilingual embedding model might do the same without the lexicon, or catch what it misses. This has not been measured, because the development environment cannot download models (huggingface.co is blocked there) and no paid embedding API is used.

This kit runs the comparison on a Windows PC, on its NVIDIA GPU when there is one. Nothing is uploaded: the model is downloaded once and runs locally.

## Run it

Needs:
- Node.js 20 or later;
- Python 3.10 to 3.12 from python.org (with the `py` launcher);
- disk space: about 2.5 GB for PyTorch with CUDA, plus 1–2.5 GB per model;
- for the GPU: a recent NVIDIA driver. `nvidia-smi` must work in a terminal.

From the repository folder (on `develop`):

```bash
powershell -ExecutionPolicy Bypass -File api\eval\embeddings\run-windows.ps1
```

The script:
1. checks the GPU (`nvidia-smi`), creates a Python environment in `api\eval\embeddings\.venv`, and installs PyTorch (the CUDA build when there is a GPU) and sentence-transformers;
2. writes the texts to encode (`export-texts.js`): the 24 briefs and 61 profiles of `matching.v1-seed`, exactly as the evaluation builds them;
3. encodes them with each model (`embed.py`), in half precision on the GPU, and keeps the vectors in `api\eval\embeddings\vectors-<model>.json`;
4. runs the evaluation twice per model: briefs as labelled, and with the category removed. It adds two systems to the usual four:
   - `embedding`: cosine similarity alone;
   - `hybrid+emb`: the production hybrid plus the similarity scaled to 0–1 per brief, times a weight chosen on the dev split only, from 0, 1, 2, 3, 4, 6, 8 and 12. A weight of 0 means the model added nothing on dev, and `hybrid+emb` is then the hybrid unchanged.
5. saves `api\eval\results\embeddings-<model>-<condition>.json` and prints the test-split nDCG@10.

Default models (all multilingual, Arabic and French included; none is trained on Darija specifically):

| Model | Size | Notes |
|---|---|---|
| `intfloat/multilingual-e5-large` | 560 M parameters | Needs `query: ` / `passage: ` prefixes (added by `embed.py`) |
| `BAAI/bge-m3` | 568 M | No prefixes; long inputs |
| `sentence-transformers/LaBSE` | 471 M | Trained for translation pairs; a cross-lingual reference |

Other options:
- `-Models "BAAI/bge-m3"` for one model; any sentence-transformers model name works.
- `-Cpu` to ignore the GPU. The results are the same, only slower.
- `-CudaWheels cu121` if PyTorch cannot use the GPU with your driver.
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
- CI step "Embedding plumbing" runs the whole chain with `embed.py --fake`, a hashed bag of words that needs no model or download. It checks the files fit together; it says nothing about quality.
