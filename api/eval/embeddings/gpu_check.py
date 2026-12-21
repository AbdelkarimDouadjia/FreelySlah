"""Can this PyTorch install really compute on this NVIDIA GPU? Prints one JSON object and exits with:

    0  ok: CUDA works and a real computation on the GPU matched the CPU
    2  no CUDA: PyTorch is a CPU build, or no GPU/driver is visible
    3  incompatible: the GPU's architecture is not in this PyTorch build (for example an RTX 50-series,
       Blackwell, sm_120, needs PyTorch built for CUDA 12.8 or later: the cu128 wheels)
    4  the computation on the GPU failed or gave a wrong result
    5  PyTorch is not installed

    python gpu_check.py                 # check this machine
    python gpu_check.py --assess FILE   # only the verdict, for a saved description (used by the tests)

`assess` is pure (no torch needed), so the verdict logic is tested in CI without a GPU.
"""
import argparse
import json
import sys

# The oldest CUDA build of PyTorch with kernels for each architecture generation (major compute capability)
MIN_CUDA_FOR_MAJOR = {12: (12, 8), 10: (12, 8)}  # Blackwell: RTX 50-series (sm_120), B100/B200 (sm_100)


def _cuda_tuple(s):
    try:
        major, minor = str(s).split(".")[:2]
        return int(major), int(minor)
    except (ValueError, AttributeError):
        return None


def assess(info):
    """info: what probe() found. Returns (code, verdict, advice)."""
    if not info.get("torch"):
        return 5, "torch_missing", "Install PyTorch (run-windows.ps1 does it)."
    if not info.get("cuda_build"):
        return 2, "cpu_build", "This PyTorch has no CUDA. Reinstall it from the CUDA wheels (run-windows.ps1 -Reinstall)."
    if not info.get("available"):
        return 2, "no_gpu", "PyTorch has CUDA but sees no GPU: update the NVIDIA driver, or run on the CPU."
    cap = info.get("capability")
    if cap:
        sm = f"sm_{cap[0]}{cap[1]}"
        arches = info.get("arch_list") or []
        need = MIN_CUDA_FOR_MAJOR.get(cap[0])
        build = _cuda_tuple(info.get("cuda_build"))
        if need and build and build < need:
            return 3, "cuda_build_too_old", f"This GPU ({sm}) needs PyTorch built for CUDA {need[0]}.{need[1]} or later (cu{need[0]}{need[1]} wheels); this one is CUDA {info.get('cuda_build')}. Reinstall: run-windows.ps1 -Reinstall."
        # The build must have kernels for this architecture (or PTX for an older one it can JIT from)
        if arches and sm not in arches and not any(a.startswith("compute_") and int(a.split("_")[1]) <= cap[0] * 10 + cap[1] for a in arches):
            return 3, "arch_not_in_build", f"This PyTorch has no kernels for {sm} (it has {', '.join(arches)}). Reinstall from newer CUDA wheels: run-windows.ps1 -Reinstall."
    test = info.get("tensor_test") or {}
    if not test.get("ok"):
        return 4, "tensor_test_failed", f"A computation on the GPU failed: {test.get('error', 'wrong result')}."
    return 0, "ok", ""


def probe():
    info = {"torch": None}
    try:
        import torch
    except ImportError:
        return info
    info.update(torch=torch.__version__, cuda_build=torch.version.cuda, available=bool(torch.cuda.is_available()))
    if not info["available"]:
        return info
    info["device"] = torch.cuda.get_device_name(0)
    info["capability"] = list(torch.cuda.get_device_capability(0))
    info["arch_list"] = list(torch.cuda.get_arch_list())
    props = torch.cuda.get_device_properties(0)
    info["memory_gb"] = round(props.total_memory / 1024**3, 1)
    info["cudnn"] = torch.backends.cudnn.version() if torch.backends.cudnn.is_available() else None
    # A real computation on the GPU, checked against the CPU (an incompatible build typically fails
    # here with "no kernel image is available for execution on the device")
    try:
        g = torch.Generator().manual_seed(0)
        a = torch.randn(512, 512, generator=g)
        b = torch.randn(512, 512, generator=g)
        want = a @ b
        got = (a.cuda() @ b.cuda()).float().cpu()
        torch.cuda.synchronize()
        err = float((got - want).abs().max())
        half = (a.cuda().half() @ b.cuda().half()).float().cpu()
        torch.cuda.synchronize()
        info["tensor_test"] = {"ok": err < 1e-2, "max_abs_error_fp32": err, "fp16_ok": bool(torch.isfinite(half).all())}
    except Exception as e:  # noqa: BLE001 - any failure is the answer
        info["tensor_test"] = {"ok": False, "error": str(e).splitlines()[0][:300]}
    return info


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--assess", help="a JSON file describing a machine (skips the probe)")
    a = ap.parse_args()
    info = json.load(open(a.assess, encoding="utf-8")) if a.assess else probe()
    code, verdict, advice = assess(info)
    print(json.dumps({**info, "verdict": verdict, "advice": advice}))
    sys.exit(code)


if __name__ == "__main__":
    main()
