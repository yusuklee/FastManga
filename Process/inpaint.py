import base64, io
import numpy as np
import cv2
from PIL import Image
from Process import rotbox


def square(r):
    return np.ones((2 * r + 1, 2 * r + 1), np.uint8)


TILE = 512      # 한 번에 지울 조각의 최대 한 변
CTX = 128       # 조각 사방에 붙여 모델에 보여줄 배경
FONT_RATIO = 0.16         # koharu 0.61.2 LEGACY_BLOCK_DILATE_FONT_RATIO
MIN_R, MAX_R = 2, 8       # LEGACY_MIN/MAX_DILATE_RADIUS
EDGE = 4        # 말풍선 모양 경계에서 안팎으로 이만큼은 테두리 선이라 칠하지도 지우지도 않는다
INK = 110       # 이보다 어두우면 글자 획
TOL = 12        # 바탕색과 이만큼 안에서 다르면 같은 색
FLAT = 0.95     # 바탕의 이 비율 이상이 같은 색이면 단색 말풍선


def disk(r):
    yy, xx = np.ogrid[-r:r + 1, -r:r + 1]
    return (xx * xx + yy * yy <= r * r).astype(np.uint8)


def decode(text):
    return np.array(Image.open(io.BytesIO(base64.b64decode(text))).convert("L")) > 127


def box_masks(image, contents):
    W, H = image.size
    out = []
    for c in contents:
        deg = rotbox.rot(c)   # 돌린 상자 (12-03): 마스크가 없으면 돌린 상자 안 전체, 넓힌 마스크도 돌린 상자 밖으로는 안 나가게 (옆 상자의 글자를 지우지 않게)
        x1, y1, x2, y2 = map(int, c.get("mask_area") or (rotbox.bbox(c["pos"], deg, W, H) if deg else c["pos"]))
        #넓히기 (12-09 사용자 결정): 읽을 때 정한 반경 grow(글자 크기의 40% · 효과음 20%, detect_ocr.GROW)가 있으면 그만큼 원으로
        #없으면(붓·예전 프로젝트) 예전처럼 네모로 2~8px. 상자 전체를 지우는 상자(마스크가 없거나, 후보가 없어 전부 칠한 마스크)는 넓히지 않는다 (12-09 사용자 결정)
        k = decode(c["mask"]) if c.get("mask") else None
        grow = int(c["grow"]) if c.get("grow") and k is not None else 0
        whole = k is None or (not grow and bool(k.all()))
        r = 0 if whole else grow or int(np.clip(round(min(x2 - x1, y2 - y1) * FONT_RATIO), MIN_R, MAX_R))
        ex1, ey1, ex2, ey2 = max(0, x1 - r), max(0, y1 - r), min(W, x2 + r), min(H, y2 + r)
        page = np.zeros((H, W), np.uint8)
        inside = rotbox.inside(c["pos"], deg, H, W) if deg else None
        if k is not None:
            page[y1:y2, x1:x2] = k
        elif deg:
            page[inside] = 1
        else:
            page[y1:y2, x1:x2] = 1
        m = cv2.dilate(page[ey1:ey2, ex1:ex2], disk(r) if grow else square(r)) > 0
        if deg:
            m &= inside[ey1:ey2, ex1:ex2]
        out.append(((ex1, ey1, ex2, ey2), m))
    return out


#마스크 없는 상자 (PROCESS 전에 Erase 한 상자, 12-09): 읽기 단계와 같은 셈(detect_ocr.ocr_boxes)으로 글자 마스크와 넓힐 반경을 만든다
#원본 그림에서 잰다 → 나중에 PROCESS 가 읽을 때·Delete 로 되돌릴 때와 같은 마스크가 나온다. 후보가 없으면 예전처럼 상자 전체
def fill(original, contents):
    todo = [k for k, c in enumerate(contents) if not c.get("mask")]
    if not todo:
        return contents
    from Process import detect_ocr
    send = [{**{key: contents[k][key] for key in ("pos", "pos_rot", "user", "sfx", "agent", "word") if contents[k].get(key) is not None}, "id": k} for k in todo]
    got = {line["id"]: line for line in detect_ocr.ocr_boxes(original, send)}
    return [{**c, **{key: got[k][key] for key in ("mask_area", "mask", "grow") if key in got[k]}} if k in got else c for k, c in enumerate(contents)]


#상자가 지운 자리(지울 때와 같은 마스크)만 원본 픽셀로 되돌린다
def restore(original, erased, contents):
    contents = fill(original, contents)
    org, arr = np.array(original.convert("RGB")), np.array(erased.convert("RGB"))
    for (x1, y1, x2, y2), m in box_masks(original, contents):
        arr[y1:y2, x1:x2][m] = org[y1:y2, x1:x2][m]
    return Image.fromarray(arr)


def merge_boxes(boxes, gap=CTX):
    for i, a in enumerate(boxes):
        for j in range(i + 1, len(boxes)):
            b = boxes[j]
            if b[0] <= a[2] + gap and a[0] - gap <= b[2] and b[1] <= a[3] + gap and a[1] - gap <= b[3]:
                boxes[i] = (min(a[0], b[0]), min(a[1], b[1]), max(a[2], b[2]), max(a[3], b[3]))
                boxes.pop(j)
                return merge_boxes(boxes, gap)
    return boxes


_lama = None
def get_lama():
    global _lama
    if _lama is None:
        import os, torch
        path = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), os.environ.get("LAMA_MODEL") or "anime-manga-big-lama.pt")   # 상대 경로면 앱 폴더 기준
        dev = torch.device("cuda" if torch.cuda.is_available() else "cpu")
        torch._C._jit_set_profiling_executor(False)   # 켜 두면 새 입력 크기마다 다시 최적화해서 조각마다 수 초씩 걸린다
        torch._C._jit_set_profiling_mode(False)
        with open(path, "rb") as f:
            _lama = torch.jit.load(f, map_location=dev).eval().to(dev)
    return _lama


#같은 크기의 조각 여러 개를 한 번에 지운다. crops: HxWx3 uint8, masks: HxW bool
def call_lama(crops, masks):
    import torch
    model = get_lama()
    dev = next(model.parameters()).device
    H, W = crops[0].shape[:2]
    ph, pw = (8 - H % 8) % 8, (8 - W % 8) % 8
    x = torch.from_numpy(np.stack([np.pad(c, ((0, ph), (0, pw), (0, 0)), mode="reflect") for c in crops])).to(dev).permute(0, 3, 1, 2).float() / 255
    m = torch.from_numpy(np.stack([np.pad(k, ((0, ph), (0, pw)), mode="reflect") for k in masks])).to(dev)[:, None].float()
    with torch.inference_mode():
        y = model(x, m)
    return list((y[:, :, :H, :W].permute(0, 2, 3, 1).clamp(0, 1) * 255).round().byte().cpu().numpy())


BUCKET = 64     # 조각 크기를 이 단위로 올림해서 같은 크기끼리 묶는다
MAX_BATCH = 8
BATCH_LIMIT = 3.0 * 1024 ** 3   # 묶음 하나의 예상 메모리 한도. 넘으면 반으로 쪼갠다. 작은 그래픽카드에서는 room() 만큼으로 줄어든다
PIXEL_BYTES = 0.72 * 1024 ** 3 / (768 * 768)   # 조각의 픽셀 하나가 잡는 그래픽카드 메모리 (11-25 잰 값: 768x768 조각 하나 0.72GB. 4개 묶음 2.9GB, 8개 묶음 5.8GB)
SPARE = 2.5 * 1024 ** 3   # 윈도우·크롬 같은 다른 프로그램 몫으로 남겨 두는 그래픽카드 메모리
ONE_PIECE = (TILE + 2 * CTX) ** 2 * PIXEL_BYTES   # 가장 큰 조각 하나 (768x768, 0.72GB)


#지우기 묶음에 쓸 수 있는 양 = 그래픽카드 전체 − PyTorch 가 잡고 있는 양(올려 둔 모델) − 여유. 남은 메모리(mem_get_info)로 재지 않는 까닭: 윈도우에서는 다른 프로그램이 쓰는 양이 안 잡힌다
def room():
    import torch
    return torch.cuda.get_device_properties(0).total_memory - torch.cuda.memory_reserved() - SPARE


#Codex 에 보낼 자리 (한 번에 지우고 그리기, backend /codex_letter) = 탐지 상자(pos) 그대로 (12-02 사용자 결정: 넓힌 지우기 상자가 아니라 상자만). 글자 마스크는 그 상자 안만 잘라서 (없으면 None)
def box_crop(image, c):
    W, H = image.size
    x1, y1, x2, y2 = max(0, int(c["pos"][0])), max(0, int(c["pos"][1])), min(W, int(round(c["pos"][2]))), min(H, int(round(c["pos"][3])))
    if not c.get("mask"):
        return (x1, y1, x2, y2), None
    (ex1, ey1, ex2, ey2), m = box_masks(image, [c])[0]
    page = np.zeros((H, W), bool)
    page[ey1:ey2, ex1:ex2] = m
    return (x1, y1, x2, y2), page[y1:y2, x1:x2]


#Codex 에 보낼 그림 · 마스크 · 가린 자리 (12-03). 돌린 상자는 상자 안을 똑바로 펴서 보낸다 → 화면이 받은 그림을 pos 자리에 pos_rot 만큼 돌려 얹는다
#돌려주는 것: (그림, 마스크 또는 None, 가린 자리 또는 None, 놓을 자리 [x1, y1, x2, y2])
def codex_crop(image, c, hide=None):
    if not rotbox.rot(c):
        (x1, y1, x2, y2), m = box_crop(image, c)
        return image.crop((x1, y1, x2, y2)), m, None if hide is None else hide[y1:y2, x1:x2], [x1, y1, x2, y2]
    W, H = image.size
    pos, deg = c["pos"], rotbox.rot(c)
    crop = Image.fromarray(rotbox.upright(np.array(image.convert("RGB")), pos, deg))
    m = None
    if c.get("mask"):
        (ex1, ey1, ex2, ey2), em = box_masks(image, [c])[0]
        page = np.zeros((H, W), np.uint8)
        page[ey1:ey2, ex1:ex2] = em
        m = rotbox.upright(page, pos, deg, nearest=True) > 0
    hidden = None if hide is None else rotbox.upright(hide.astype(np.uint8), pos, deg, nearest=True) > 0
    return crop, m, hidden, [round(v) for v in pos]


#model: "lama" 또는 "flux" (FLUX.3 Klein, Process/flux.py). 흐름은 같고 조각을 지우는 모델만 다르다 (11-27). 지우기에는 Codex 를 안 쓴다 (12-03 사용자 결정)
#original: 원본 쪽 그림. 주면 마스크 없는 상자의 글자 마스크를 원본에서 만든다 (fill). 안 주면 그런 상자는 상자 전체
def inpaint_lama(image, contents, tile=None, model="lama", original=None):
    if original is not None:
        contents = fill(original, contents)
    use_flux = model == "flux"
    if use_flux:
        from Process import flux
    tile = tile or (flux.TILE if use_flux else TILE)
    arr = np.array(image.convert("RGB"))
    h, w = arr.shape[:2]
    page_mask = np.zeros((h, w), bool)
    done = np.zeros((h, w), bool)   # 말풍선 색으로 칠한 말풍선 (테두리 포함). 다른 글자의 LaMa 가 덮어쓰지 않게
    boxes = []
    for c, ((x1, y1, x2, y2), m) in zip(contents, box_masks(image, contents)):
        if c.get("bubble_mask"):   # 단색 말풍선은 LaMa 없이 안쪽(테두리 띠 제외)을 통째로 말풍선 색으로 칠한다. 뒤 그림이 비치는 말풍선은 LaMa 로
            bx1, by1, bx2, by2 = c["bubble_area"]
            shape = decode(c["bubble_mask"]).astype(np.uint8)
            inner = cv2.erode(shape, square(EDGE)) > 0
            crop = arr[by1:by2, bx1:bx2]
            bg = inner & ~(cv2.dilate((crop.mean(2) < INK).astype(np.uint8), square(5)) > 0)   # 글자 획과 그 둘레는 빼고 바탕만
            if bg.any():
                med = np.median(crop[bg], 0)
                if (np.abs(crop[bg] - med).max(1) <= TOL).mean() >= FLAT:
                    crop[inner] = med.astype(np.uint8)
                    done[by1:by2, bx1:bx2] |= cv2.dilate(shape, square(EDGE)) > 0
                    continue
        page_mask[y1:y2, x1:x2] |= m
        boxes.append((x1, y1, x2, y2))
    page_mask &= ~done
    groups = {}
    for bx1, by1, bx2, by2 in merge_boxes(boxes):
        for y1 in range(by1, by2, tile):
            for x1 in range(bx1, bx2, tile):
                x2, y2 = min(x1 + tile, bx2), min(y1 + tile, by2)
                cx1, cy1, cx2, cy2 = max(0, x1 - CTX), max(0, y1 - CTX), min(w, x2 + CTX), min(h, y2 + CTX)
                key = (-(-(cy2 - cy1) // BUCKET) * BUCKET, -(-(cx2 - cx1) // BUCKET) * BUCKET)
                groups.setdefault(key, []).append((x1, y1, x2, y2, cx1, cy1, cx2, cy2))
    import torch
    limit = BATCH_LIMIT
    if use_flux and torch.cuda.is_available():
        torch.cuda.empty_cache()   # FLUX 는 다른 프로그램(sd-cli)이라, PyTorch 가 잡아 둔 빈 메모리를 돌려준다
    elif torch.cuda.is_available():
        if groups:
            get_lama()   # 아래에서 잴 때 LaMa 모델도 올라가 있게
        torch.cuda.empty_cache()   # 앞 단계·앞 페이지가 쓰고 남긴 빈 메모리를 돌려주고 시작한다
        if groups:
            #묶음 한도를 그래픽카드에 맞춘다 (11-26): 쓸 수 있는 양이 3GB 이상이면 3GB, 모자라면 그만큼. 가장 큰 조각 하나도 안 들어갈 때만 지우기에 안 쓰는 모델을 내린다
            if room() <= ONE_PIECE:
                from Process import detect_ocr
                detect_ocr.unload()
            limit = min(BATCH_LIMIT, room())
    #묶음 = 같은 크기 조각을 MAX_BATCH 개씩. 큰 묶음부터 돌린다: 작은 것부터 돌리면 뒤의 큰 묶음이 앞에서 받아 둔 메모리에 안 들어가 새로 받아 와서 쌓인다 (f7 6쪽 6.5GB → 큰 것부터면 뒤 묶음이 빈자리에 들어감)
    #가장 큰 묶음의 예상 메모리가 한도를 넘으면 반으로 쪼개고 다시 정렬한다. 안 넘을 때까지 (f7 19쪽: 768x768 조각 8개 묶음 7.1GB → 4개씩 둘 4.3GB, 지운 그림은 같음)
    need = lambda b: len(b[2]) * b[0] * b[1] * PIXEL_BYTES
    batches = sorted(((BH, BW, jobs[i:i + MAX_BATCH]) for (BH, BW), jobs in groups.items() for i in range(0, len(jobs), MAX_BATCH)), key=need, reverse=True)
    while batches and need(batches[0]) > limit and len(batches[0][2]) > 1:
        BH, BW, jobs = batches.pop(0)
        half = (len(jobs) + 1) // 2
        batches = sorted(batches + [(BH, BW, jobs[:half]), (BH, BW, jobs[half:])], key=need, reverse=True)
    for BH, BW, chunk in batches:
        crops, masks = [], []
        for x1, y1, x2, y2, cx1, cy1, cx2, cy2 in chunk:
            crop, mk = arr[cy1:cy2, cx1:cx2], page_mask[cy1:cy2, cx1:cx2]
            ch, cw = crop.shape[:2]
            crops.append(np.pad(crop, ((0, BH - ch), (0, BW - cw), (0, 0)), mode="reflect"))
            masks.append(np.pad(mk, ((0, BH - ch), (0, BW - cw)), mode="reflect"))
        outs = [flux.erase(c, k) if k.any() else c for c, k in zip(crops, masks)] if use_flux else call_lama(crops, masks)   # FLUX 는 조각 하나씩. 지울 것이 없는 조각은 건너뛴다
        for (x1, y1, x2, y2, cx1, cy1, cx2, cy2), out in zip(chunk, outs):
            m = page_mask[y1:y2, x1:x2]
            arr[y1:y2, x1:x2][m] = out[y1 - cy1:y2 - cy1, x1 - cx1:x2 - cx1][m]
    return Image.fromarray(arr)
