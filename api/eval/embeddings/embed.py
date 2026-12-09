"""Encode the matching evaluation texts with a multilingual embedding model.

    python embed.py --model intfloat/multilingual-e5-large [--texts texts.json] [--out vectors-<slug>.json]
    python embed.py --fake           # no model, no download: hashed bag of words, to test the plumbing

Runs on an NVIDIA GPU when PyTorch sees one and passes gpu_check.py (half precision by default),
otherwise on the CPU (full precision). The output records the versions, device, precision, batch
size, timings and peak GPU memory, so a result can be traced to how it was produced. Only the texts in
texts.json are read and nothing is sent anywhere: the model is downloaded once from Hugging Face and
runs locally.
"""
import argparse
import hashlib
import json
import math
import platform
import re
import sys
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent

# How each model expects queries and passages to be marked (from their model cards)
PREFIXES = {
    "intfloat/multilingual-e5-large": ("query: ", "passage: "),
    "intfloat/multilingual-e5-base": ("query: ", "passage: "),
    "intfloat/multilingual-e5-small": ("query: ", "passage: "),
    "intfloat/multilingual-e5-large-instruct": (
        "Instruct: Given a client's project request, find freelancers whose profile fits it\nQuery: ",
        "",
    ),
    "BAAI/bge-m3": ("", ""),
    "sentence-transformers/LaBSE": ("", ""),
    "sentence-transformers/paraphrase-multilingual-mpnet-base-v2": ("", ""),
}


def slug(name):
    return re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")


def fake_encode(texts, dim=256):
    out = []
    for t in texts:
        v = [0.0] * dim
        for w in re.findall(r"\w+", t.lower()):
            h = int(hashlib.sha1(w.encode()).hexdigest(), 16)
            v[h % dim] += 1.0 if (h >> 8) % 2 else -1.0
        n = math.sqrt(sum(x * x for x in v)) or 1.0
        out.append([round(x / n, 6) for x in v])
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--model", default="intfloat/multilingual-e5-large")
    ap.add_argument("--texts", default=str(HERE / "texts.json"))
    ap.add_argument("--out")
    ap.add_argument("--batch", type=int, default=32, help="texts per batch; halved automatically if the GPU runs out of memory")
    ap.add_argument("--precision", choices=["auto", "fp16", "fp32"], default="auto", help="auto: fp16 on the GPU, fp32 on the CPU")
    ap.add_argument("--cpu", action="store_true", help="ignore the GPU")
    ap.add_argument("--fake", action="store_true", help="hashed bag of words, no model (tests only)")
    a = ap.parse_args()

    texts = json.loads(Path(a.texts).read_text(encoding="utf-8"))
    queries, passages = texts["queries"], texts["passages"]
    started = time.time()

    if a.fake:
        model_name, device, versions = "fake-hashed-bow", "cpu", {}
        qv, pv = fake_encode(queries), fake_encode(passages)
        run = {"precision": "fp32", "batch": None}
    else:
        try:
            import torch
            from sentence_transformers import SentenceTransformer
            import sentence_transformers
        except ImportError:
            sys.exit("Missing packages: run run-windows.ps1, or pip install torch sentence-transformers")
        cuda = torch.cuda.is_available() and not a.cpu
        if cuda:
            from gpu_check import assess, probe

            check = probe()
            code, verdict, advice = assess(check)
            if code != 0:
                sys.exit(f"The GPU can't be used ({verdict}): {advice} Or run with --cpu.")
        device = f"cuda ({torch.cuda.get_device_name(0)})" if cuda else "cpu"
        precision = a.precision if a.precision != "auto" else ("fp16" if cuda else "fp32")
        if precision == "fp16" and not cuda:
            sys.exit("fp16 is for the GPU; use --precision fp32 on the CPU.")
        loaded = time.time()
        model = SentenceTransformer(a.model, device="cuda" if cuda else "cpu")
        if precision == "fp16":
            model.half()
        load_seconds = round(time.time() - loaded, 1)
        qp, pp = PREFIXES.get(a.model, ("", ""))
        if a.model not in PREFIXES:
            print(f"note: no known query/passage prefixes for {a.model}; encoding the texts as they are")
        batch = a.batch
        if cuda:
            torch.cuda.reset_peak_memory_stats()

        def enc(xs):
            nonlocal batch
            while True:
                try:
                    t = time.time()
                    v = model.encode(xs, batch_size=batch, normalize_embeddings=True, show_progress_bar=True).tolist()
                    if cuda:
                        torch.cuda.synchronize()
                    return v, time.time() - t
                except torch.cuda.OutOfMemoryError:
                    if batch == 1:
                        raise
                    torch.cuda.empty_cache()
                    batch = max(1, batch // 2)
                    print(f"out of GPU memory: retrying with batches of {batch}")

        qv, q_s = enc([qp + q for q in queries])
        pv, p_s = enc([pp + p for p in passages])
        model_name = a.model
        versions = {"torch": torch.__version__, "sentence_transformers": sentence_transformers.__version__, "cuda": torch.version.cuda}
        n = len(queries) + len(passages)
        run = {
            "precision": precision,
            "batch": batch,
            "load_seconds": load_seconds,
            "encode_seconds": round(q_s + p_s, 2),
            "ms_per_text": round(1000 * (q_s + p_s) / max(1, n), 2),
            "texts_per_second": round(n / max(1e-9, q_s + p_s), 1),
        }
        if cuda:
            run["peak_gpu_memory_mb"] = round(torch.cuda.max_memory_allocated() / 1024**2)
            run["gpu"] = {k: check.get(k) for k in ("device", "capability", "memory_gb", "cudnn")}
    out = Path(a.out) if a.out else HERE / f"vectors-{slug(model_name)}.json"
    result = {
        "dataset": texts["dataset"],
        "model": model_name,
        "device": device,
        "seconds": round(time.time() - started, 1),
        "python": platform.python_version(),
        "versions": versions,
        "run": run,
        "queries": {t: [round(x, 6) for x in v] for t, v in zip(queries, qv)},
        "passages": {t: [round(x, 6) for x in v] for t, v in zip(passages, pv)},
    }
    out.write_text(json.dumps(result, ensure_ascii=False), encoding="utf-8")
    print(f"{len(queries)} queries, {len(passages)} passages, {len(qv[0])} dimensions on {device} ({run['precision']}) in {result['seconds']} s -> {out}")


if __name__ == "__main__":
    main()
