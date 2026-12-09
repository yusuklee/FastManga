import warnings, logging
warnings.filterwarnings("ignore")
logging.disable(logging.WARNING)

import os, re, base64, io, time, atexit, threading, subprocess
from concurrent.futures import ThreadPoolExecutor
import requests
import numpy as np
import cv2
from PIL import Image
from dotenv import load_dotenv
from huggingface_hub import hf_hub_download
from safetensors.torch import load_file
from rfdetr import RFDETRSeg2XLarge
from rfdetr.models.postprocess import PostProcess

load_dotenv()

HAS_TEXT = re.compile(r'[ぁ-んァ-ヶ一-龯가-힣0-9A-Za-z]')

#상자와 글자 마스크를 같이 내는 탐지 모델 (12-09 사용자 결정: 1920 모델 하나의 상자·마스크. 16비트)
#가중치 = mayocream/koharu-layout-highres(68077eb0) 를 16비트로만 바꾼 사본 (내려받기 절반. 결과는 원본과 같다)
RF_REPO, RF_REV, RF_SIZE = "yusuklee/koharu-layout-highres-fp16", "f6e1cc98202bf451601cbf1a7d2fa78d4e004341", 1920
_rfdetr = None


#RF-DETR 는 후보 160개의 마스크를 전부 페이지 크기로 키운 뒤에 점수 낮은 것을 버린다 (큰 페이지에서 2.8GB)
#점수는 마스크와 상관없이 먼저 정해지므로, 먼저 버리고 남은 것만 키운다 (결과는 같다)
class KeepThenResize(PostProcess):
    def forward(self, outputs, target_sizes):
        import torch
        import torch.nn.functional as F
        logits, masks = outputs["pred_logits"], outputs["pred_masks"]
        results = super().forward({"pred_logits": logits, "pred_boxes": outputs["pred_boxes"]}, target_sizes)   # 마스크 없이: 점수·종류·상자만
        picked = torch.topk(logits.sigmoid().view(logits.shape[0], -1), self.num_select, dim=1)[1] // logits.shape[2]   # 후보마다 몇 번째 마스크인가
        for i, r in enumerate(results):
            keep = r["scores"] >= LOW
            h, w = target_sizes[i].tolist()
            r.update(scores=r["scores"][keep], labels=r["labels"][keep], boxes=r["boxes"][keep],
                     masks=F.interpolate(masks[i][picked[i][keep]].unsqueeze(1), size=(int(h), int(w)), mode="bilinear", align_corners=False) > 0.0)
        return results


def get_rfdetr():
    global _rfdetr
    if _rfdetr is None:
        m = RFDETRSeg2XLarge(pretrain_weights=None, resolution=RF_SIZE, num_select=160, num_classes=4)
        m.model.model.load_state_dict(
            load_file(hf_hub_download(RF_REPO, "model.safetensors", revision=RF_REV), device="cpu"),
            strict=True,
        )
        m.model.class_names = ["text", "onomatopoeia", "bubble", "panel"]
        m.model.postprocess = KeepThenResize(num_select=m.model.postprocess.num_select)
        if m.model.device.type == "cuda":
            import torch
            m.optimize_for_inference(compile=False, dtype=torch.float16)
            m.model.model.to("cpu")
            torch.cuda.empty_cache()
        _rfdetr = m
    return _rfdetr


get_rfdetr()


PADDLE_REPO = "PaddlePaddle/PaddleOCR-VL-1.6-GGUF"
PADDLE_FILES = ("PaddleOCR-VL-1.6-GGUF.gguf", "PaddleOCR-VL-1.6-GGUF-mmproj.gguf")
PADDLE_PORT = 8791
PADDLE_SLOTS = 4
paddle_status = {"state": "idle", "text": "", "done": 0, "total": 0}   # idle / downloading / starting / ready / error
_paddle_proc = None
_paddle_lock = threading.Lock()


def paddle_running():
    return _paddle_proc is not None and _paddle_proc.poll() is None


def paddle_stop():
    global _paddle_proc
    from Process.translate import kill_port
    if paddle_running():
        _paddle_proc.terminate()
        _paddle_proc.wait(10)
    _paddle_proc = None
    kill_port(PADDLE_PORT)   # 이전 서버가 남긴 고아 프로세스까지

atexit.register(paddle_stop)


def paddle_ensure():
    global _paddle_proc
    from Process.translate import download, llama_exe, GGUF_DIR, LLAMA_DIR
    with _paddle_lock:
        if paddle_running():
            return
        try:
            paddle_stop()   # 포트에 남은 이전 프로세스 정리
            exe = llama_exe()
            paths = [os.path.join(GGUF_DIR, f) for f in PADDLE_FILES]
            for f, path in zip(PADDLE_FILES, paths):
                download(f"https://huggingface.co/{PADDLE_REPO}/resolve/main/{f}", path, f, paddle_status)
            paddle_status.update(state="starting", text="PaddleOCR-VL", done=0, total=0)
            log = open(os.path.join(LLAMA_DIR, "ocr_server.log"), "w", encoding="utf-8")
            _paddle_proc = subprocess.Popen([exe, "-m", paths[0], "--mmproj", paths[1], "--host", "127.0.0.1", "--port", str(PADDLE_PORT),
                                             "-np", str(PADDLE_SLOTS), "-c", str(4096 * PADDLE_SLOTS), "--reasoning-budget", "0"],
                                            stdout=log, stderr=subprocess.STDOUT, creationflags=subprocess.CREATE_NO_WINDOW)
            t = time.time()
            while True:
                if _paddle_proc.poll() is not None:
                    raise RuntimeError("OCR server stopped (see llama/ocr_server.log)")
                try:
                    if requests.get(f"http://127.0.0.1:{PADDLE_PORT}/health", timeout=2).ok:
                        break
                except requests.RequestException:
                    pass
                if time.time() - t > 300:
                    raise RuntimeError("OCR server did not start in 5 minutes")
                time.sleep(0.5)
            paddle_status.update(state="ready", text="PaddleOCR-VL")
        except Exception as e:
            paddle_status.update(state="error", text=str(e))
            raise


#프런트가 detect 전에 부른다: 바로 돌아가고 받기·띄우기는 뒤에서. 진행은 paddle_status 로
def paddle_prepare():
    if paddle_running():
        paddle_status.update(state="ready", text="PaddleOCR-VL")
        return
    paddle_status.update(state="starting", text="PaddleOCR-VL", done=0, total=0)
    threading.Thread(target=paddle_ensure, daemon=True).start()


JP_SPACE = re.compile(r"(?<=[ぁ-んァ-ヶ一-龯ー、。「」！？])\s+(?=[ぁ-んァ-ヶ一-龯ー、。「」！？])")   # 일본어 글자 사이 공백은 뺀다 (한국어·영어 띄어쓰기는 유지)

def _paddle_one(crop):
    buf = io.BytesIO()
    crop.save(buf, "PNG")
    r = requests.post(f"http://127.0.0.1:{PADDLE_PORT}/v1/chat/completions", json={
        "messages": [{"role": "user", "content": [{"type": "image_url", "image_url": {"url": "data:image/png;base64," + base64.b64encode(buf.getvalue()).decode()}},
                                                  {"type": "text", "text": "OCR:"}]}],
        "temperature": 0, "max_tokens": 512}, timeout=600)
    r.raise_for_status()
    text = re.sub(r"\s+", " ", r.json()["choices"][0]["message"]["content"]).strip()
    return JP_SPACE.sub("", text)


def paddle_ocr(crops):
    if not crops:
        return []
    paddle_ensure()
    with ThreadPoolExecutor(PADDLE_SLOTS) as ex:
        return list(ex.map(_paddle_one, crops))


def ocr_texts(crops, ocr="hayai"):
    if ocr == "paddle":
        return paddle_ocr(crops)
    from Process import hayai
    return hayai.recognize(crops)


#조각 그림들을 같은 높이로 맞춰 흰 여백을 두고 가로로 붙인다 (떨어진 글자를 한 단어로 읽게)
def join_crops(crops, h=300, gap=30):
    ims = [c.convert("RGB").resize((max(1, round(c.width * h / c.height)), h)) for c in crops]
    out = Image.new("RGB", (sum(i.width for i in ims) + gap * (len(ims) + 1), h + gap * 2), "white")
    x = gap
    for im in ims:
        out.paste(im, (x, gap))
        x += im.width + gap
    return out


def latin(s):   # 글자(띄어쓰기 빼고)의 60% 이상이 로마자
    t = [ch for ch in s if not ch.isspace()]
    return len(t) >= 3 and sum(ch.isascii() and ch.isalpha() for ch in t) >= 0.6 * len(t)


def ocr_boxes(image, boxes, ocr="hayai"):
    image = image.convert("RGB")
    arr = np.array(image)
    W, H = image.size
    from Process import rotbox
    #돌린 상자(pos_rot, 12-03)는 그 상자를 감싸는 똑바른 상자로 마스크·색을 재고, 마스크는 돌린 상자 안으로 자른다. 글자는 똑바로 편 그림으로 읽는다
    text_boxes = [rotbox.bbox(b["pos"], rotbox.rot(b), W, H) if rotbox.rot(b) else (max(0, int(b["pos"][0])), max(0, int(b["pos"][1])), min(W, int(b["pos"][2])), min(H, int(b["pos"][3]))) for b in boxes]
    def clip(b, erase, mask):   # 돌린 상자 밖의 마스크는 버린다 (옆 상자의 글자를 지우지 않게)
        if not rotbox.rot(b):
            return mask
        x1, y1, x2, y2 = erase
        return np.logical_and(mask, rotbox.inside(b["pos"], rotbox.rot(b), H, W)[y1:y2, x1:x2])

    #comic-text-detector 는 대사 줄의 기울기(text_angle)에만 쓴다 (12-09: 글자 마스크는 RF-DETR, 글자 크기는 글자 수로만)
    prob, line_map = get_word_line_maps(image)
    page_mask = filter_expand_ctd_mask(prob)
    cands = [c for c in rf_page(image) if c["kind"] in GROW]   # 대사·효과음 후보 (점수 LOW 이상). 탐지 때 구한 것을 다시 쓴다
    #읽기 전에 (12-09, Koharu 를 따름): 자른 그림 안에 든 다른 상자의 글자를 그 그림의 가운데 색으로 덮는다 (상자가 옆 글자까지 덮어도 제 글자만 읽게)
    hi = [c for c in cands if c["score"] >= TH[c["kind"]]]
    def own_crop(b, pos):
        x1, y1, x2, y2 = pos
        crop = arr[y1:y2, x1:x2].copy()
        other = np.zeros(crop.shape[:2], bool)
        for c in hi:
            cx1, cy1, cx2, cy2 = c["pos"]
            ix1, iy1, ix2, iy2 = max(x1, cx1), max(y1, cy1), min(x2, cx2), min(y2, cy2)
            if ix2 > ix1 and iy2 > iy1:
                other[iy1 - y1:iy2 - y1, ix1 - x1:ix2 - x1] |= c["mask"][iy1 - cy1:iy2 - cy1, ix1 - cx1:ix2 - cx1]
        own = rf_mask(cands, b, pos)[0]
        if own is not None:
            other &= ~own
        if other.any():
            other = cv2.dilate(other.astype(np.uint8), square(3)) > 0
            if own is not None:
                other &= ~own
            crop[other] = np.median(crop.reshape(-1, 3), axis=0)
        return Image.fromarray(crop)
    crops = [Image.fromarray(rotbox.upright(arr, rotbox.grow(b["pos"]), rotbox.rot(b))) if rotbox.rot(b) else own_crop(b, pos) for b, pos in zip(boxes, text_boxes)]   # 펴서 읽을 때는 조금 넓혀서 (글자 끝이 잘리지 않게)
    # 사용자가 이은 상자: 순서대로 같은 높이로 맞춰 가로로 이어 붙여 한 번에 읽고, 첫 상자에 넣는다 (나머지는 빈 글자)
    groups = {}
    for i, b in enumerate(boxes):
        if b.get("group") is not None:
            groups.setdefault(b["group"], []).append(i)
    grouped = {i for idx in groups.values() for i in idx}
    given = {i for i, b in enumerate(boxes) if b.get("agent") and (b.get("word") or "").strip()}   # Agent detect 상자 (12-03): 에이전트가 읽은 원문을 쓰고 OCR 은 안 한다. 마스크·색·크기는 다른 상자처럼 잰다
    solo = [i for i in range(len(crops)) if i not in grouped and i not in given]
    words = [boxes[i]["word"] if i in given else "" for i in range(len(crops))]
    for i, w in zip(solo, ocr_texts([crops[i] for i in solo], ocr)):
        words[i] = w
    #돌린 상자를 편 그림이 세로로 길고 읽은 글이 거의 로마자면 옆으로 누운 영어 줄이다 → 눕혀서 다시 읽는다 (세로로는 잘못 읽는다, 12-03)
    side = [i for i in solo if rotbox.rot(boxes[i]) and crops[i].height > 1.5 * crops[i].width and latin(words[i])]
    for i, w in zip(side, ocr_texts([crops[i].rotate(90, expand=True) for i in side], ocr) if side else []):
        words[i] = w
    for idx in groups.values():   # 묶음은 따로 읽는다 (다른 조각과 한 번에 읽으면 결과가 흔들림)
        idx.sort(key=lambda i: boxes[i].get("order") or 0)
        words[idx[0]] = ocr_texts([join_crops([crops[i] for i in idx])], ocr)[0]
    #이은 상자는 상자마다 따로도 읽어 둔다: 효과음 늘이기를 그 상자의 글자 수로 재야 해서 (묶음 글자는 첫 상자에만 들어감)
    box_words = dict(zip(sorted(grouped), ocr_texts([crops[i] for i in sorted(grouped)], ocr))) if grouped else {}

    lines = []
    from Process.sfx_style import stroke_width, sfx_colors, letter_size
    for i_, (b, pos, word) in enumerate(zip(boxes, text_boxes, words)):
        if not HAS_TEXT.search(word):
            if not b.get("user") and b.get("group") is None:
                continue
            word = ""
        # 글자 마스크 (12-09 사용자 결정): 대사·효과음 모두 RF-DETR 후보의 마스크 (rf_mask). 후보가 없으면 상자 전체 (found = False)
        # 글자색·테두리·굵기를 정하는 방식은 대사와 효과음이 같다 (enclosed_colors)
        painted = bool(b.get("wand") and b.get("mask") and b.get("mask_area"))   # 에이전트가 칠한 마스크 (agents_tool.paint_mask, 12-09): RF-DETR 후보 대신 그 마스크를 그대로 쓴다 (상자로 자르지 않는다)
        if painted:
            erase = [int(v) for v in b["mask_area"]]
            mask = np.array(Image.open(io.BytesIO(base64.b64decode(b["mask"]))).convert("L")) > 127
            found, kind = True, "text" if b.get("mask_kind") == "text" or not b.get("sfx") else "onomatopoeia"   # mask_kind = 앱이 RF-DETR 대사 후보로 만든 마스크 (Agent detect): 넓히기 40%
        else:
            mask, kind = rf_mask(cands, b, pos)
            found = mask is not None
            erase = [int(v) for v in pos]
            mask = clip(b, erase, mask if found else np.ones((erase[3] - erase[1], erase[2] - erase[0]), bool))
        #글자 수: 이 상자에 든 글자. 이은 상자는 묶음 글자가 첫 상자에만 있어, 빈 상자는 상자마다 따로 읽어 둔 글자로 센다
        count = len("".join(word.split())) or (len("".join(box_words.get(i_, "").split())) if b.get("group") is not None else 0)
        src = b["pos"] if rotbox.rot(b) else pos   # 돌린 상자는 돌리기 전 상자의 크기
        bw, bh = src[2] - src[0], src[3] - src[1]
        letter = bool(b.get("sfx")) and found   # 효과음의 회전·크기도 이 마스크를 감싸는 가장 작은 직사각형으로 정한다 (11-19 결정: 탐지기가 잡은 상자도 사람이 그린 상자와 같게)
        if b.get("sfx"):   # 효과음: 글자 마스크 → 최적의 직사각형 → 직사각형에서 색 (11-20 결정)
            color, stroke, stroke_w, glyph = sfx_colors(image, pos, erase, mask if found else None)
            size = letter_size(mask, box_words.get(i_, word) if b.get("group") is not None else word) if found else 0   # 글자 마스크를 감싸는 직사각형 ÷ 글자 수 (11-27)
            if not size and count:   # 글자 마스크가 없는 효과음 (RF-DETR 후보 없음, 12-09): Agent detect 상자와 같은 셈 = 긴 변 ÷ 글자 수 의 80%, 그것이 짧은 변보다 크면 짧은 변
                one = max(bw, bh) / count
                size = round(0.8 * one if one < min(bw, bh) else min(bw, bh))
        else:              # 대사: RF-DETR 상자에서 색
            size = round((bw * bh / count) ** 0.5) if count else 0   # 글자 크기 (11-19 결정): 글자 상자 넓이 ÷ 글자 수 의 제곱근 (글자 하나가 차지하는 정사각형의 한 변)
            own = np.zeros((H, W), bool)   # 이 상자의 글자 자리 (페이지 크기)
            if found:
                own[erase[1]:erase[3], erase[0]:erase[2]] = mask
            color, stroke, stroke_w, glyph = enclosed_colors(arr, pos, own)
        size = size or None   # 글자가 없으면 글자 크기도 없다 (12-09 사용자 결정: 전에는 CTD 로 잰 예비값). 번역을 손으로 넣으면 화면이 상자에 맞춰 그린다
        lines.append({
            **({"id": b["id"]} if "id" in b else {}),
            "pos": [float(v) for v in b["pos"]] if rotbox.rot(b) else pos,
            **({"pos_rot": b["pos_rot"]} if rotbox.rot(b) else {}),
            "mask_area": erase,
            "word": word,
            "page": 1,
            "mask": mask_to_text(mask),
            "bubble": b.get("bubble"),
            **({"bubble_area": b["bubble_area"], "bubble_mask": b["bubble_mask"]} if b.get("bubble_mask") else {}),
            **({"user": True} if b.get("user") else {}),
            **({"wand": True} if painted else {}),
            **({"mask_kind": "text"} if painted and b.get("mask_kind") == "text" else {}),
            **({"letter": True} if letter else {}),   # mask 가 글자 모양 그대로(선+속)다 → 효과음 렌더가 이 마스크로 색·굵기·기울기를 잰다
            **({"sfx": True} if b.get("sfx") else {}),
            **({"group": b["group"], "order": b.get("order"), "box_word": box_words.get(i_, "")} if b.get("group") is not None else {}),
            "font_size": size,
            **({"grow": max(1, int(size * GROW[kind] + 0.5))} if found and size else {}),   # 지울 때 마스크를 이 반경(px)의 원으로 넓힌다 (inpaint.box_masks)
            "angle": text_angle(line_map, page_mask, pos),
            "color": color,
            "stroke": stroke,
            "stroke_width": stroke_w,        # 테두리 굵기(px). 테두리가 없으면 None
            "thick": stroke_width(glyph),    # 획 굵기(px). 프런트가 번역문 획을 이 굵기에 맞춘다
        })
    return lines


#신뢰도 하한 (12-09 사용자 결정). 탐지기가 스스로 잡는 상자와 그 마스크: 대사 0.25 · 효과음 0.4 · 말풍선 0.4 · 컷 0.4
TH = {"text": 0.25, "onomatopoeia": 0.4, "bubble": 0.4, "panel": 0.4}
LOW = 0.1   # 사용자가 그린 상자의 글자 마스크는 이 점수 이상(0.1 포함)의 대사·효과음 후보로 만든다
GROW = {"text": 0.40, "onomatopoeia": 0.20}   # 지울 때 글자 마스크를 글자 크기의 이 비율만큼 원으로 넓힌다 (대사 40% · 효과음 20%)

_pages = {}   # 쪽 그림 → 후보 목록. 탐지 때 구한 것을 읽기·지우기가 다시 쓴다 (같은 쪽을 두 번 돌리지 않게)
_rf_lock = threading.Lock()


#겹친 후보 정리 (12-09 사용자 결정). Koharu 의 방식(koharu-ml 의 processor.rs · suppress.rs)을 따랐다. 문턱값을 넘은 후보에만 쓴다
#1) 한 자리에서 대사와 효과음이 같이 나오면 대사만 남긴다
#2) 같은 종류의 중복(효과음 빼고): 점수 높은 것부터 남기고, 상자가 반 넘게 같거나(IoU 0.5) 대사가 다른 대사에 80% 이상 들어가 있으면 뺀다
#3) 효과음 중복(상자가 그만큼 겹치고 작은 쪽 마스크의 반 이상이 겹침)은 하나로 합친다: 감싸는 네모 + 마스크 합침. 더 합칠 것이 없을 때까지
#4) 두 글자 마스크가 같이 덮은 픽셀은 작은 상자가 갖는다 (큰 상자의 마스크에서 뺀다)
def rf_clean(cands):
    area = lambda b: max(0, b[2] - b[0]) * max(0, b[3] - b[1])
    def overlap(a, b):   # (IoU, 작은 상자가 다른 상자에 든 비율)
        both = max(0, min(a[2], b[2]) - max(a[0], b[0])) * max(0, min(a[3], b[3]) - max(a[1], b[1]))
        return both / max(1, area(a) + area(b) - both), both / max(1, min(area(a), area(b)))
    def full(c, box):   # 후보 마스크를 box 크기로
        m = np.zeros((box[3] - box[1], box[2] - box[0]), bool)
        x1, y1, x2, y2 = c["pos"]
        m[y1 - box[1]:y2 - box[1], x1 - box[0]:x2 - box[0]] = c["mask"]
        return m
    texts = {c["pos"] for c in cands if c["kind"] == "text"}
    kept = []
    for c in sorted((c for c in cands if not (c["kind"] == "onomatopoeia" and c["pos"] in texts)), key=lambda c: -c["score"]):
        dup = lambda k: k["kind"] == c["kind"] and (overlap(k["pos"], c["pos"])[0] >= 0.5 or (c["kind"] == "text" and overlap(k["pos"], c["pos"])[1] >= 0.8))
        if c["kind"] == "onomatopoeia" or not any(dup(k) for k in kept):
            kept.append(c)
    fx = [c for c in kept if c["kind"] == "onomatopoeia"]
    while True:
        merged = []
        for c in sorted(fx, key=lambda c: -c["score"]):
            for o in merged:
                iou, nested = overlap(o["pos"], c["pos"])
                if iou < 0.5 and nested < 0.8:
                    continue
                box = (min(o["pos"][0], c["pos"][0]), min(o["pos"][1], c["pos"][1]), max(o["pos"][2], c["pos"][2]), max(o["pos"][3], c["pos"][3]))
                a, b = full(o, box), full(c, box)
                small = min(int(a.sum()), int(b.sum()))
                if small and (a & b).sum() / small >= 0.5:
                    wa, wb = area(o["pos"]), area(c["pos"])
                    o.update(pos=box, mask=a | b, score=(o["score"] * wa + c["score"] * wb) / max(1, wa + wb))
                    break
            else:
                merged.append(dict(c))
        if len(merged) == len(fx):
            break
        fx = merged
    return rf_share([c for c in kept if c["kind"] != "onomatopoeia"] + fx)


#마스크 나눠 갖기: 두 글자 후보의 마스크가 같이 덮은 픽셀은 작은 상자가 갖는다 (큰 상자의 마스크에서 뺀다). 작은 상자부터 본다
def rf_share(out):
    area = lambda b: max(0, b[2] - b[0]) * max(0, b[3] - b[1])
    letters = sorted((c for c in out if c["kind"] in GROW), key=lambda c: area(c["pos"]))
    for i, s in enumerate(letters):
        for l in letters[i + 1:]:
            x1, y1, x2, y2 = max(s["pos"][0], l["pos"][0]), max(s["pos"][1], l["pos"][1]), min(s["pos"][2], l["pos"][2]), min(s["pos"][3], l["pos"][3])
            if x2 > x1 and y2 > y1:
                sx, sy, lx, ly = s["pos"][0], s["pos"][1], l["pos"][0], l["pos"][1]
                l["mask"][y1 - ly:y2 - ly, x1 - lx:x2 - lx] &= ~s["mask"][y1 - sy:y2 - sy, x1 - sx:x2 - sx]
    return out


#쪽 하나의 RF-DETR 후보: [{pos: (x1, y1, x2, y2), kind: text/onomatopoeia/bubble/panel, score, mask: 상자 크기 bool}]
#대사·효과음은 LOW 이상을 모두, 말풍선·컷은 TH 이상만 담는다
def rf_page(image):
    import hashlib
    image = image.convert("RGB")
    W, H = image.size
    key = (hashlib.md5(image.tobytes()).digest(), W, H, TH["text"], TH["onomatopoeia"])   # 겹친 후보 정리가 문턱값을 따르니 문턱값도 같이 (설정 창 Thresholds)
    with _rf_lock:
        if key not in _pages:
            d = get_rfdetr().predict(image, threshold=LOW - 1e-6)
            out = []
            for k, name in enumerate(d.data["class_name"]):
                s = float(d.confidence[k])
                if name not in TH or s < (LOW if name in GROW else TH[name]):
                    continue
                x1, y1, x2, y2 = (int(v) for v in d.xyxy[k])
                x1, y1, x2, y2 = max(0, x1), max(0, y1), min(W, x2 + 1), min(H, y2 + 1)
                if x2 - x1 < 2 or y2 - y1 < 2:
                    continue
                out.append({"pos": (x1, y1, x2, y2), "kind": name, "score": s, "mask": np.asarray(d.mask[k], bool)[y1:y2, x1:x2].copy()})
            if len(_pages) >= 64:
                _pages.pop(next(iter(_pages)))
            _pages[key] = rf_clean([c for c in out if c["score"] >= TH[c["kind"]]]) + [c for c in out if c["score"] < TH[c["kind"]]]   # 문턱값을 넘은 후보는 겹친 것을 정리해서 둔다
        return _pages[key]


#상자의 글자 마스크 (12-09): 상자 안에 반 넘게 들어오는 후보의 마스크를 합친다
#탐지기가 잡은 상자 = 같은 종류의 후보(TH 이상). 사용자가 그린 상자 = 대사·효과음 후보 모두(LOW 이상). 탐지기 상자에 맞는 후보가 없으면 LOW 까지 내려 본다
#돌려주는 것: (상자 크기 bool 마스크 또는 None(후보 없음), 넓힐 때의 종류 = 사용자 상자는 점수가 가장 높은 후보의 종류)
def rf_mask(cands, b, pos):
    x1, y1, x2, y2 = (int(v) for v in pos)
    kind = "onomatopoeia" if b.get("sfx") else "text"
    def part(c):   # 후보 마스크 중 이 상자 안에 든 부분과 그 자리
        cx1, cy1, cx2, cy2 = c["pos"]
        ix1, iy1, ix2, iy2 = max(x1, cx1), max(y1, cy1), min(x2, cx2), min(y2, cy2)
        if ix2 <= ix1 or iy2 <= iy1:
            return None
        return (ix1, iy1, ix2, iy2), c["mask"][iy1 - cy1:iy2 - cy1, ix1 - cx1:ix2 - cx1]
    near = []
    for c in cands:
        if c["kind"] not in GROW:   # 글자 마스크는 대사·효과음 후보만 (말풍선·컷 후보는 안 쓴다)
            continue
        p = part(c)
        if p is not None and p[1].sum() * 2 >= c["mask"].sum() > 0:
            near.append((c, p))
    picks = near if b.get("user") else [n for n in near if n[0]["kind"] == kind and n[0]["score"] >= TH[kind]] or near
    m = np.zeros((y2 - y1, x2 - x1), bool)
    for _, ((ix1, iy1, ix2, iy2), k) in picks:
        m[iy1 - y1:iy2 - y1, ix1 - x1:ix2 - x1] |= k
    if not m.any():
        return None, kind
    if b.get("user"):
        kind = max(picks, key=lambda n: n[0]["score"])[0]["kind"]
    return m, kind


#같은 말풍선 안에서 옆으로 붙은 세로줄(위아래가 반 이상 겹치고 사이가 줄 폭보다 좁음)은 한 문장이 쪼개져 잡힌 것 → 한 상자로
#(위아래로 떨어진 두 대사는 그대로 둔다)
def merge_columns(boxes, owners, sfx):
    boxes, owners, sfx = list(boxes), list(owners), list(sfx)
    def joined(a, b):
        gap = max(b[0] - a[2], a[0] - b[2])
        overlap = min(a[3], b[3]) - max(a[1], b[1])
        return gap < min(a[2] - a[0], b[2] - b[0]) and overlap > 0.5 * min(a[3] - a[1], b[3] - b[1])
    i = 0
    while i < len(boxes):
        j = next((j for j in range(i + 1, len(boxes)) if owners[i] and owners[j] == owners[i] and not sfx[i] and not sfx[j] and joined(boxes[i], boxes[j])), None)
        if j is None:
            i += 1
            continue
        a, b = boxes[i], boxes.pop(j); owners.pop(j); sfx.pop(j)
        boxes[i] = (min(a[0], b[0]), min(a[1], b[1]), max(a[2], b[2]), max(a[3], b[3]))
    return boxes, owners, sfx


#DETECT: RF-DETR 로 글자 상자·말풍선만 찾는다 (OCR 없음). id 는 0 부터, word 는 빈 문자열
def detect_boxes(file, classes=("text",)):
    cands = [c for c in rf_page(file) if c["score"] >= TH[c["kind"]]]
    found = [c for c in cands if c["kind"] in classes and c["mask"].any()]   # 글자를 작은 상자에 다 내준 후보는 상자가 아니다 (rf_clean)
    shapes = {c["pos"]: c["mask"] for c in cands if c["kind"] == "bubble"}   # 말풍선 실제 모양 (말풍선 상자 크기)
    text_boxes = [c["pos"] for c in found]
    sfx = [c["kind"] == "onomatopoeia" for c in found]
    owners = assign_bubbles(text_boxes, shapes)
    text_boxes, owners, sfx = merge_columns(text_boxes, owners, sfx)
    # bubble: 글자가 든 말풍선 (렌더 영역. 여럿이 같이 쓰면 프런트가 나눈다). bubble_area/bubble_mask: 말풍선 모양 (지우기·폭 재기)
    return [{"id": i, "pos": p, "bubble": o,
             **({"bubble_area": o, "bubble_mask": mask_to_text(shapes[o])} if o else {}),
             "word": "", "page": 1, **({"sfx": True} if s else {})}
            for i, (p, o, s) in enumerate(zip(text_boxes, owners, sfx))]


def snap_color(c):   # 어두우면 검정, 밝으면 흰색으로 맞춘다
    l = 54 * c[0] + 183 * c[1] + 19 * c[2]
    return (0, 0, 0) if l <= 64 * 256 else (255, 255, 255) if l >= 191 * 256 else tuple(int(round(v)) for v in c)


def color_between(c, a, b):   # c 가 a 와 b 를 섞은 색인가 (글자 가장자리가 번진 색)
    seg = b - a
    t = np.dot(c - a, seg) / max(np.dot(seg, seg), 1e-6)
    return 0 <= t <= 1 and ((c - a - t * seg) ** 2).sum() <= 24 * 24 * 3


#대사 글자색·테두리 (11-15 결정). 글자 상자를 2px 넓혀 그 안 픽셀을 4가지 색으로 묶는다(바탕, 가장 어두운 색, 가장 밝은 색, 그 셋과 가장 먼 색).
#한 색을 벽으로 쳤을 때 상자 가장자리에서 닿을 수 없는(갇힌) 다른 색이 있으면 갇힌 색 = 글자색, 벽 색 = 테두리색.
#후보가 여럿이면 (두 색의 차이) × (갇힌 픽셀 중 글자 마스크 안에 있는 수) 가 가장 큰 쪽. 갇힌 색이 없으면 바탕과 가장 다른 색이 글자색, 테두리 없음.
#letter: 페이지 크기 글자 마스크 (RF-DETR). 갇힌 색을 찾는 방식은 Koharu 의 detection.rs 를 따랐다
#→ (글자색, 테두리색 또는 None, 테두리 굵기 px 또는 None, 글자색으로 본 픽셀(넓힌 상자 크기 bool)). 효과음 렌더(sfx_style.measure)도 이걸 쓴다
def enclosed_colors(arr, box, letter):
    H, W = arr.shape[:2]
    x1, y1, x2, y2 = max(0, box[0] - 2), max(0, box[1] - 2), min(W, box[2] + 2), min(H, box[3] + 2)
    crop, ins = arr[y1:y2, x1:x2].astype(np.int64), letter[y1:y2, x1:x2]
    h, w = crop.shape[:2]
    if h < 5 or w < 5:
        return "#000000", None, None, np.zeros((h, w), bool)
    hexc = lambda c: "#%02x%02x%02x" % snap_color(c)
    dist2 = lambda a, b: float(((a - b) ** 2).sum())
    lum = lambda c: 54 * c[:, 0] + 183 * c[:, 1] + 19 * c[:, 2]
    med = lambda m: np.median(crop[m], axis=0)
    band = np.ones((h, w), bool)
    band[2:-2, 2:-2] = False
    seed = np.median(crop[band], axis=0)   # 가장자리 2px 띠의 가운데값 = 바탕색
    px = crop.reshape(-1, 3)
    _, inv, cnt = np.unique((px[:, 0] >> 4) * 256 + (px[:, 1] >> 4) * 16 + (px[:, 2] >> 4), return_inverse=True, return_counts=True)   # 색을 채널마다 16단계로 줄여 모은다
    pal = np.zeros((len(cnt), 3))
    np.add.at(pal, inv, px)
    pal /= cnt[:, None]
    ok = np.nonzero(cnt >= 4)[0] if (cnt >= 4).any() else np.arange(len(cnt))
    centers = [seed, pal[ok[np.argmin(lum(pal[ok]))]], pal[ok[np.argmax(lum(pal[ok]))]]]
    far = np.min([((pal - c) ** 2).sum(1) for c in centers], axis=0) * np.minimum(cnt, 64)
    centers = np.array(centers + [pal[np.argmax(far)]], float)
    for _ in range(4):   # 가까운 색끼리 묶기를 4번
        near = np.argmin(((pal[:, None] - centers[None]) ** 2).sum(2), axis=1)
        for k in range(4):
            if (near == k).any():
                centers[k] = (pal[near == k] * cnt[near == k, None]).sum(0) / cnt[near == k].sum()
    lab = np.argmin(((px[:, None].astype(float) - centers[None]) ** 2).sum(2), axis=1).reshape(h, w)   # 픽셀마다 몇 번 색인가
    used = [k for k in range(4) if (lab == k).any()]
    back = min(used, key=lambda k: dist2(centers[k], seed))
    bg = med(lab == back)
    best = None
    for s in used:
        wall = lab == s
        if s == back or wall.sum() < 8:
            continue
        _, comp = cv2.connectedComponents(np.pad(~wall, 1, constant_values=True).astype(np.uint8), connectivity=4)
        outside = (comp == comp[0, 0])[1:-1, 1:-1]   # 벽을 못 넘고 상자 가장자리에서 닿는 곳
        _, wcomp = cv2.connectedComponents(wall.astype(np.uint8), connectivity=8)
        for f in used:
            fill = (lab == f) & ~outside   # 벽 안에 갇힌 픽셀
            if f == s or fill.sum() < 8:
                continue
            ids = np.unique(wcomp[(cv2.dilate(fill.astype(np.uint8), square(1)) > 0) & wall])
            stroke = np.isin(wcomp, ids[ids > 0])   # 갇힌 픽셀을 감싼 벽
            if stroke.sum() < 8:
                continue
            fc, sc = med(fill), med(stroke)
            if min(dist2(fc, sc), dist2(fc, bg), dist2(sc, bg)) < 32 * 32 or color_between(fc, sc, bg) or color_between(sc, fc, bg) or snap_color(fc) == snap_color(sc):
                continue
            width = cv2.distanceTransform((~fill).astype(np.uint8), cv2.DIST_L2, 5)[stroke & (cv2.dilate(outside.astype(np.uint8), square(1)) > 0)]   # 벽 바깥쪽 끝에서 글자까지
            width = width[width > 0]
            if len(width) < 8 or np.median(width) < 2:
                continue
            score = dist2(fc, sc) * min(int((fill & ins).sum()), 4096)
            if best is None or score > best[0]:
                best = (score, hexc(fc), hexc(sc), float(np.median(width)), fill & ins if (fill & ins).sum() >= 50 else fill)
    if best:
        return best[1:]
    if len(used) == 1:
        return hexc(med(lab == used[0])), None, None, lab == used[0]
    def ink(k):
        m = lab == k
        n = int((m & ins).sum())
        return dist2(med(m), bg) * min(n + int(m.sum()) if n >= 8 else int(m.sum()), 4096)
    k = max([k for k in used if k != back], key=ink)
    m = (lab == k) & ins
    m = m if m.sum() >= 8 else lab == k
    return hexc(med(m)), None, None, m


#글자 상자 가운데 점이 들어간 말풍선. bubbles: {말풍선 상자: 그 상자 크기의 모양}
def assign_bubbles(boxes, bubbles):
    def owner(box):
        cx, cy = (box[0] + box[2]) // 2, (box[1] + box[3]) // 2
        return next((b for b, m in bubbles.items() if b[0] <= cx < b[2] and b[1] <= cy < b[3] and m[cy - b[1], cx - b[0]]), None)
    return [owner(b) for b in boxes]


#dmMaze/comic-text-detector 의 comictextdetector.pt 를 TorchScript 파일 하나로 옮긴 것 (글자 마스크·글자 줄을 내는 부분만. 모델 코드 없이 돈다)
#12-09 부터 글자 마스크는 RF-DETR 가 낸다. 이 모델은 대사 줄의 기울기(text_angle)에만 쓴다
#(11-25: onnxruntime 으로 돌리던 onnx 를 바꿈. onnx 는 1.16GB 를 잡고 놓지 않았다 → 토치 16비트는 0.3GB, 창고 비우기로 같이 비워진다. 29쪽 320개: 읽은 글자·색·굵기 전부 같음)
CTD_MODEL = os.environ.get("CTD_MODEL", "comictextdetector.jit.pt")
CTD_SIZE = 1024
BINARY_THRESHOLD = 60 / 255
CLOSE_RADIUS = 10
DILATE_RADIUS = 3

_ctd = None
def get_ctd():
    global _ctd
    if _ctd is None:
        import torch
        path = CTD_MODEL
        if not os.path.exists(path):
            path = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), CTD_MODEL)
        cuda = torch.cuda.is_available()   # GPU 에서는 16비트(fp16)로 돌린다
        torch._C._jit_set_profiling_executor(False)   # LaMa 와 같은 설정 (inpaint.get_lama)
        torch._C._jit_set_profiling_mode(False)
        m = torch.jit.load(path, map_location="cuda" if cuda else "cpu").eval()
        _ctd = m.half() if cuda else m
    return _ctd


#상자 찾기·글자 읽기 모델(RF-DETR, CTD, HAYAI)을 그래픽카드에서 내린다. 다음에 쓸 때 저절로 다시 올라간다
#지우기를 시작할 때 그래픽카드 메모리가 모자라면 부른다 (inpaint.inpaint_lama)
def unload():
    global _rfdetr, _ctd
    import gc, torch
    from Process import hayai
    if _rfdetr is None and _ctd is None and hayai._model is None:
        return
    _rfdetr = _ctd = None
    with hayai._lock:
        hayai._model = hayai._processor = hayai._tokenizer = None
    gc.collect()
    torch.cuda.empty_cache()


def get_word_line_maps(image):
    import torch
    W, H = image.size
    s = CTD_SIZE / max(W, H)
    rw, rh = round(W * s), round(H * s)

    canvas = np.zeros((CTD_SIZE, CTD_SIZE, 3), np.uint8)
    canvas[:rh, :rw] = np.array(image.convert("RGB").resize((rw, rh)))
    inp = canvas.transpose(2, 0, 1)[None].astype(np.float32) / 255.0

    model = get_ctd()
    first = next(model.parameters())
    with torch.inference_mode():
        word, line = model(torch.from_numpy(inp).to(first.device, first.dtype))
    word, line = word[0, 0].float().cpu().numpy(), line[0, 0].float().cpu().numpy()
    up = lambda m: cv2.resize(m[:rh, :rw], (W, H), interpolation=cv2.INTER_LINEAR)
    return up(word), up(line)


def square(r):
    return np.ones((2 * r + 1, 2 * r + 1), np.uint8)


def filter_expand_ctd_mask(ctd_mask):
    m = (ctd_mask >= BINARY_THRESHOLD).astype(np.uint8)
    m = cv2.morphologyEx(m, cv2.MORPH_CLOSE, square(CLOSE_RADIUS))
    return cv2.dilate(m, square(DILATE_RADIUS)) > 0


def mask_to_text(mask_box):
    buf = io.BytesIO()
    Image.fromarray(mask_box.astype(np.uint8)*255).save(buf,format="PNG")
    return base64.b64encode(buf.getvalue()).decode()


LINE_THRESHOLD = 0.5
MIN_LINE_AREA = 50       # 이보다 작은 심지는 잡음


#길쭉하지 않은 덩어리·세로 줄은 빼고, 3도 미만은 0 (멀쩡한 대사가 삐뚤어지지 않게)
#기울기는 줄의 아래 가장자리(밑선)로 잰다: 위에 붙은 후리가나에 안 끌리게
def text_angle(line_map, mask, box):
    x1, y1, x2, y2 = box
    comp = (line_map[y1:y2, x1:x2] >= LINE_THRESHOLD).astype(np.uint8)
    n, labels, st, _ = cv2.connectedComponentsWithStats(comp)
    sub = mask[y1:y2, x1:x2]
    angles, weights = [], []
    for i in range(1, n):
        if st[i, cv2.CC_STAT_AREA] < MIN_LINE_AREA:
            continue
        ys, xs = np.nonzero(sub & (labels == i))
        if len(xs) < 50:
            continue
        pts = np.stack([xs, ys], 1).astype(np.float32)
        ev, evec = np.linalg.eigh(np.cov((pts - pts.mean(0)).T))
        if ev[1] < 6 * max(ev[0], 1e-6):   # 길이가 높이의 2.5배는 돼야 방향이 믿을 만하다
            continue
        a = np.degrees(np.arctan2(evec[1, 1], evec[0, 1]))
        a = a - 180 if a > 90 else a + 180 if a <= -90 else a
        if abs(a) > 45:   # 세로 줄
            continue
        cols = np.unique(xs)
        if len(cols) < 20:
            continue
        bottom = np.array([ys[xs == c].max() for c in cols], np.float32)
        step = max(1, len(cols) // 3)
        a = float(np.degrees(np.arctan(np.median((bottom[step:] - bottom[:-step]) / (cols[step:] - cols[:-step])))))
        angles.append(a)
        weights.append(len(xs))
    if not angles:
        return 0
    order = np.argsort(angles)
    cum = np.cumsum(np.array(weights)[order])
    a = float(np.array(angles)[order][np.searchsorted(cum, cum[-1] / 2)])
    return round(a, 1) if abs(a) >= 3 else 0
