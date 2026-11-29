#FLUX.3 Klein 으로 지우기 (11-27): stable-diffusion.cpp 의 sd-cli.exe 를 불러 조각 전체를 지시문대로 다시 그리게 한다 (코하루·당근과 같은 방식. 모델에 마스크는 안 준다)
#LaMa 와 같은 흐름(inpaint.inpaint_lama)에서 모델만 바꿔 부른다. 조각은 하나씩 차례로 (실행 프로그램이 한 번에 그림 하나만 받는다)
#처음 FLUX 를 고를 때 실행 프로그램 약 1GB 와 모델 6.7GB 를 앱 폴더의 flux/ 에 받는다 (FLUX_DIR 로 다른 폴더를 줄 수 있다)
import os, subprocess, tempfile, threading, zipfile
import numpy as np, cv2
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DIR = os.environ.get("FLUX_DIR") or os.path.join(ROOT, "flux")
SD, MD = os.path.join(DIR, "sd"), os.path.join(DIR, "models")
EXE = os.path.join(SD, "sd-cli.exe")
RELEASE = "https://github.com/leejet/stable-diffusion.cpp/releases/download/master-1141-e637c7b/"
RUNNER = ["sd-master-e637c7b-bin-win-cuda12-x64.zip", "cudart-sd-bin-win-cu12-x64.zip"]
#코하루가 받는 것과 같은 파일 (4비트 본체, 4비트 글 읽는 부분, 그림 풀고 묶는 부분)
MODELS = [("unsloth/flux-3-image-klein-GGUF", "flux-3-image-klein-UD-Q4_K_XL.gguf"),
          ("Qwen/Qwen3-VL-4B-Instruct-GGUF", "Qwen3VL-4B-Instruct-Q4_K_M.gguf"),
          ("black-forest-labs/FLUX.2-small-decoder", "full_encoder_small_decoder.safetensors")]
TILE = 1024     # 한 번에 지울 조각의 최대 한 변 (LaMa 는 512). 큰 효과음이 여러 조각으로 쪼개지면 글자로 못 알아봐서 크게 잡는다
STEPS = 4       # 당근과 같다 (24쪽 도퓻 두 상자: 4단계로 깨끗이 지움, 조각당 그리기 8초)
#당근의 지시문. 코하루의 기본 지시문으로는 속이 빈 큰 가타카나를 그림으로 보고 남겼다
PROMPT = "Remove all text and sound effects, including large bold black katakana lettering. Preserve the existing speech bubbles and the original artwork."

status = {"state": "idle", "text": "", "pct": None}
_lock = threading.Lock()


def ready():
    return os.path.exists(EXE) and all(os.path.exists(os.path.join(MD, f)) for _, f in MODELS)


def _run():
    from Process.setup import fetch
    try:
        os.makedirs(SD, exist_ok=True); os.makedirs(MD, exist_ok=True)
        jobs = [(RELEASE + z, os.path.join(SD, z)) for z in RUNNER if not os.path.exists(EXE)] + [(f"https://huggingface.co/{r}/resolve/main/{f}", os.path.join(MD, f)) for r, f in MODELS if not os.path.exists(os.path.join(MD, f))]
        for k, (url, dest) in enumerate(jobs):
            name = os.path.basename(dest)
            fetch(url, dest + ".part", lambda got, total: status.update(state="working", text=f"Downloading FLUX {k + 1}/{len(jobs)}  {name}  {got / 1e9:.1f} GB / {total / 1e9:.1f} GB", pct=int(100 * got / total)))
            if dest.endswith(".zip"):
                status.update(state="working", text=f"Unpacking {name}", pct=None)
                with zipfile.ZipFile(dest + ".part") as z:
                    z.extractall(SD)
                os.remove(dest + ".part")
            else:
                os.replace(dest + ".part", dest)
        status.update(state="ready", text="", pct=None)
    except Exception as e:
        print(f"[flux] download failed: {type(e).__name__}: {e}", flush=True)
        status.update(state="error", text=str(e)[:300], pct=None)


#없는 파일을 받기 시작한다 (다 있으면 바로 ready). 진행은 status 로
def prepare():
    with _lock:
        if ready():
            status.update(state="ready", text="", pct=None)
        elif status["state"] != "working":
            status.update(state="working", text="Checking", pct=None)
            threading.Thread(target=_run, daemon=True).start()
    return status


#조각 하나를 지운다. crop: HxWx3 uint8, mask: HxW bool (모델에는 안 주고, 색 맞추기에만 쓴다) → 글자를 지운 조각 (같은 크기). 붙이는 것은 부른 쪽이 마스크 자리에만 한다
def erase(crop, mask):
    h, w = crop.shape[:2]
    H, W = -(-h // 16) * 16, -(-w // 16) * 16   # 가로·세로는 16 의 배수
    with tempfile.TemporaryDirectory() as d:
        src, out = os.path.join(d, "in.png"), os.path.join(d, "out.png")
        Image.fromarray(np.pad(crop, ((0, H - h), (0, W - w), (0, 0)), mode="reflect")).save(src)
        r = subprocess.run([EXE, "--diffusion-model", os.path.join(MD, MODELS[0][1]), "--llm", os.path.join(MD, MODELS[1][1]), "--vae", os.path.join(MD, MODELS[2][1]),
                            "--cfg-scale", "1.0", "--steps", str(STEPS), "--sampling-method", "euler", "-r", src, "-p", PROMPT, "-W", str(W), "-H", str(H), "--seed", "42", "--offload-to-cpu", "-o", out],
                           capture_output=True, text=True, encoding="utf-8", errors="replace", creationflags=subprocess.CREATE_NO_WINDOW)
        if r.returncode or not os.path.exists(out):
            raise RuntimeError("FLUX failed: " + (r.stderr or r.stdout).strip()[-300:])
        a = np.asarray(Image.open(out).convert("RGB").resize((W, H), Image.LANCZOS))[:h, :w].astype(np.float32)
    #색 맞추기 (코하루 tone.rs 를 단순하게): 모델은 조각 전체의 색조를 조금 바꾼다. 마스크에서 먼 곳 중 모델이 거의 안 바꾼 픽셀로 채널별 a·x+b 를 맞춘다
    o = crop.astype(np.float32)
    kept = (cv2.dilate(mask.astype(np.uint8), np.ones((41, 41), np.uint8)) == 0) & (np.abs(a - o).max(2) < 40)
    if kept.sum() > 500:
        for ch in range(3):
            k, b = np.polyfit(a[..., ch][kept], o[..., ch][kept], 1)
            a[..., ch] = a[..., ch] * k + b
    return np.clip(a, 0, 255).astype(np.uint8)
