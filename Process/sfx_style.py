#효과음: 원본에서 재는 값(글자색·회전·늘이기·글자 크기·중복 상자)만 구한다. 그리기는 화면(frontend/src/components/editor/sfx.ts)이 한다 (11-28)
import math, threading, hashlib
import numpy as np, cv2
from Process.inpaint import decode

_lock = threading.Lock()


_SMALL_KANA = set("ッっャゃュゅョょァィゥェォぁぃぅぇぉヮゎ")
_NOT_LETTER = set("ー〜~…・.。、,!?！？♡♥❤☆★「」『』()（） \u3000-")


#늘이기 (11-20 결정): 글자 마스크를 감싸는 직사각형의 긴 변을 일본어 글자 수로 나눈 한 칸의 세로 ÷ 가로 (작은 글자 ッ·ュ 는 반 칸). 1.0~1.5
def stretch_of(rect, word):
    _, _, w, h, _ = rect
    n = max(1.0, sum(0.5 if ch in _SMALL_KANA else 1 for ch in (word or "") if ch not in _NOT_LETTER))
    r = (h / n) / w if h > w * 1.1 else h / (w / n)
    return float(np.clip(r, 1.0, 1.5))


def stroke_width(mask):
    m = mask.astype(np.uint8)
    if m.sum() < 10:
        return 0.0
    d = cv2.distanceTransform(m, cv2.DIST_L2, cv2.DIST_MASK_PRECISE)   # 정밀 거리 (3x3 근사는 값이 3.8·5.5·7.6 처럼 몇 단계로만 나온다)
    return float(4 * d[m > 0].mean())   # 획 폭 w 의 거리 평균은 w/4


#원본과 지운 그림이 다른 곳 = 지운 글자
def diff_mask(jp, bg):
    d = np.abs(np.asarray(jp).astype(np.int16) - np.asarray(bg).astype(np.int16)).sum(2) > 60
    d = cv2.morphologyEx(d.astype(np.uint8), cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
    return cv2.morphologyEx(d, cv2.MORPH_CLOSE, np.ones((5, 5), np.uint8)) > 0


#효과음 색 (11-20 결정): 1. SAM 2.1 글자 마스크 → 2. 그 마스크를 감싸는 가장 작은 직사각형(cv2.minAreaRect) → 3. 직사각형을 바로 세워 그 안에서 색을 잰다
#색을 재는 방식은 대사와 같다(detect_ocr.enclosed_colors: 갇힌 색 = 글자색, 가둔 색 = 테두리색, 가둔 벽의 두께 = 테두리 굵기). 대사는 RF-DETR 상자에서 잰다
#page: 페이지(PIL, RGB), pos: 효과음 상자(탐지기 상자 또는 사람이 그린 상자). → (글자색, 테두리색 또는 None, 테두리 굵기 또는 None, 글자색으로 본 픽셀)
def sfx_colors(page, pos):
    from Process import sam_mask
    from Process.detect_ocr import enclosed_colors
    W, H = page.size
    #1. SAM 2.1 글자 마스크
    ar, k = sam_mask.letter_mask(page, pos)
    ys, xs = np.nonzero(k)
    if len(xs) < 3:   # 마스크가 비면 직사각형을 못 만든다 → 상자에서
        return enclosed_colors(np.asarray(page), pos, np.zeros((H, W), bool))
    #2. 최적의 직사각형
    (cx, cy), (w, h), a = cv2.minAreaRect(np.stack([xs + ar[0], ys + ar[1]], 1).astype(np.float32))
    #3. 직사각형을 바로 세워 그 안에서 색 (갇힌 색 후보 점수에 쓰는 글자 마스크는 SAM 2.1 둘째 후보)
    area, masks, _ = sam_mask.candidates(page, pos)
    glyphs = np.zeros((H, W), np.uint8)
    glyphs[area[1]:area[3], area[0]:area[2]] = masks[1]
    R = cv2.getRotationMatrix2D((cx, cy), a, 1.0)
    arr = cv2.warpAffine(np.asarray(page), R, (W, H), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
    glyphs = cv2.warpAffine(glyphs, R, (W, H), flags=cv2.INTER_NEAREST) > 0
    return enclosed_colors(arr, (int(cx - w / 2), int(cy - h / 2), int(math.ceil(cx + w / 2)), int(math.ceil(cy + h / 2))), glyphs)


#효과음 렌더용: 글자색(sfx_colors)과 글자 넓이
def measure(page, pos):
    color, outline, width, fill = sfx_colors(page, pos)
    if fill.sum() < 50:
        return None
    return dict(area=int(fill.sum()), color=[int(color[i:i + 2], 16) / 255 for i in (1, 3, 5)])


#같은 페이지의 같은 상자는 한 번만 잰다 (11-27). key = 페이지 그림의 md5
_measured = {}
def measure_once(key, page, pos):
    k = (key, *pos)
    if k not in _measured:
        if len(_measured) >= 2048:
            _measured.pop(next(iter(_measured)))
        _measured[k] = measure(page, pos)
    return _measured[k]


#글자 줄의 기울기(도). 세로축 기준, + 면 아래가 오른쪽. 덩어리가 길쭉하지 않으면(글자 하나 등) 방향이 없어 0
def tilt(d):
    ys, xs = np.nonzero(d)
    if len(xs) < 50:
        return 0.0
    val, vec = np.linalg.eigh(np.cov(np.stack([xs - xs.mean(), ys - ys.mean()])))
    if val[1] < 3.0 * max(val[0], 1e-6):   # 긴 축이 짧은 축의 √3 배 미만
        return 0.0
    vx, vy = vec[:, 1]
    if vy < 0:
        vx, vy = -vx, -vy
    a = math.degrees(math.atan2(vx, vy))
    if abs(a) > 45:   # 가로로 긴 줄: 가로축 기준 (+ 면 오른쪽 끝이 위)
        a = a - 90 if a > 0 else a + 90
    return float(np.clip(a, -30, 30))


#글자 마스크를 감싸는 가장 작은 직사각형(cv2.minAreaRect): (가운데 x, 가운데 y, 가로, 세로, 기울기)
#기울기 부호는 tilt 와 같다 (세로축 기준, + 면 아래가 오른쪽). 글자 하나짜리도 잴 수 있다. 깨끗한 글자 마스크(SAM 2.1)가 있을 때만 쓴다
def min_rect(mask):
    ys, xs = np.nonzero(mask)
    rect = cv2.minAreaRect(np.stack([xs, ys], 1).astype(np.float32))
    box = cv2.boxPoints(rect)
    e1, e2 = box[1] - box[0], box[2] - box[1]
    v, h = (e1, e2) if abs(e1[1]) > abs(e1[0]) else (e2, e1)   # 세로에 가까운 변, 가로에 가까운 변
    if v[1] < 0:
        v = -v
    return rect[0][0], rect[0][1], float(np.hypot(*h)), float(np.hypot(*v)), float(np.clip(math.degrees(math.atan2(v[0], v[1])), -30, 30))


#효과음의 글자 크기 (11-27 사용자 결정): 글자 한 칸의 크기. 글자 마스크를 감싸는 직사각형에서 긴 변 ÷ 글자 수(한 칸의 길이)와 짧은 변(줄의 폭) 중 작은 쪽
#글자 수는 기호(!·♡·… 등)를 빼고 센다 (장음 ー 는 한 칸을 차지하니 센다). 마스크가 비었으면 0 (부른 쪽이 예전 값을 쓴다)
#전에는 상자 안에서 가장 큰 잉크 덩어리의 긴 변으로 쟀다 → 상자에 옆 그림의 선이 걸리면 그 선 길이가 글자 크기가 됐다 (25쪽 쭈릅: 같은 글씨인데 62px 와 110px)
#넓이 ÷ 글자 수의 제곱근(대사 방식)도 해 봤는데 글자 사이 빈 곳까지 들어가 크게 나왔다 (24쪽 작은 효과음 13개 중 7개가 5% 를 넘음)
def letter_size(mask, word, rect=None):   # rect: 이미 구한 min_rect (있으면 다시 안 잰다)
    if mask is None or mask.sum() < 50:
        return 0
    _, _, w, h, _ = rect or min_rect(mask)
    n = max(1, sum(1 for ch in (word or "") if not ch.isspace() and (ch in "ー〜~" or ch not in _NOT_LETTER)))
    return int(round(min(min(w, h), max(w, h) / n)))


_SMALL = str.maketrans("ぁぃぅぇぉゃゅょゎ", "あいうえおやゆよわ")
_JSTRIP = set("っッーｰ〜~…・.。、,!?！？♡♥❤☆★「」『』()（） \u3000-")
def jnorm(t):
    import unicodedata
    out = []
    for ch in unicodedata.normalize("NFD", t or ""):
        if ch in ("\u3099", "\u309a") or ch in _JSTRIP:
            continue
        if "ァ" <= ch <= "ヶ":
            ch = chr(ord(ch) - 0x60)
        out.append(ch)
    return "".join(out).translate(_SMALL)


def text_mask(original, erased):
    o = np.asarray(original.convert("RGB")).astype(np.int16)
    e = np.asarray(erased.convert("RGB")).astype(np.int16)
    return np.abs(o - e).sum(2) > 60


def dedup(contents, textmask=None):
    def area(b):
        return max(1, b[2] - b[0]) * max(1, b[3] - b[1])

    def inter(a, b):
        return max(0, min(a[2], b[2]) - max(a[0], b[0])) * max(0, min(a[3], b[3]) - max(a[1], b[1]))

    items = []
    for c in contents:
        x1, y1, x2, y2 = [int(v) for v in c["pos"]]
        t = float(textmask[max(0, y1):max(0, y2), max(0, x1):max(0, x2)].sum()) if textmask is not None else float(area(c["pos"]))
        items.append(dict(c, _n=jnorm(c.get("word")), _t=t, _d=t / area(c["pos"])))
    related = lambda x, y: (not x["_n"]) or (not y["_n"]) or x["_n"] in y["_n"] or y["_n"] in x["_n"]
    alive = list(range(len(items)))
    for i in sorted(alive, key=lambda i: -area(items[i]["pos"])):
        B = items[i]
        kids = [items[k] for k in alive if k != i and area(items[k]["pos"]) < area(B["pos"]) and inter(B["pos"], items[k]["pos"]) > 0.6 * area(items[k]["pos"])]
        other = sum(1 for C in kids if not related(B, C))
        if other >= 2 and other > len(kids) - other:
            alive.remove(i)
    changed = True
    while changed:
        changed = False
        for i in alive:
            for k in alive:
                A, C = items[i], items[k]
                if i == k or not A["_n"] or A["_n"] != C["_n"] or A["_t"] < C["_t"]:
                    continue
                if inter(A["pos"], C["pos"]) <= 0.4 * min(area(A["pos"]), area(C["pos"])):
                    continue
                alive.remove(k if A["_d"] >= 0.75 * C["_d"] else i)
                changed = True
                break
            if changed:
                break
    kept = []
    for i in sorted(alive, key=lambda i: (-len(items[i]["_n"]), -items[i]["_t"])):
        c = items[i]
        if any(inter(c["pos"], k["pos"]) > 0.4 * min(area(c["pos"]), area(k["pos"])) for k in kept):
            continue
        kept.append(c)
    return [{k: v for k, v in c.items() if k not in ("_n", "_t", "_d")} for c in kept]


#효과음 상자마다 원본에서 잰 값 (화면이 이 값으로 그린다). original·erased: PIL 페이지. contents: 페이지 상자 전부
#→ {상자 id: {keep, color, tilt, stretch, cap, rect, area}}. keep = 그릴 상자 (중복 상자·글자를 못 잰 상자는 False)
#color = 글자색 "#rrggbb", tilt = 회전(도, 반시계 +), stretch = 늘이기(세로/가로), cap = 원본 글자 크기(px), rect = 글자 마스크를 감싸는 직사각형 [가운데 x, 가운데 y, 가로, 세로] (페이지 좌표, 사람이 그린 상자만), area = 글자 넓이 (이은 상자의 폰트를 고를 때)
#돌린 탐지 상자 (12-03): 감싸는 똑바른 상자로 재고, 글자 마스크는 돌린 상자 안만 쓴다
def _flat(c, W, H):
    from Process import rotbox
    deg = rotbox.rot(c)
    if not deg:
        return c
    d = {**c, "pos": list(rotbox.bbox(c["pos"], deg, W, H))}
    if c.get("mask") and c.get("mask_area"):
        import base64, io
        from PIL import Image
        x1, y1 = int(c["mask_area"][0]), int(c["mask_area"][1])
        k = decode(c["mask"])
        ins = rotbox.inside(c["pos"], deg, H, W)[y1:y1 + k.shape[0], x1:x1 + k.shape[1]]
        k = k[:ins.shape[0], :ins.shape[1]] & ins
        buf = io.BytesIO()
        Image.fromarray((k * 255).astype(np.uint8)).save(buf, format="PNG")
        d["mask"] = base64.b64encode(buf.getvalue()).decode()
    return d


def measure_page(original, erased, contents):
    page = original.convert("RGB")
    src = np.array(page)
    out = np.array(erased.convert("RGB"))
    H, W = out.shape[:2]
    contents = [_flat(c, W, H) for c in contents]
    sfx = [c for c in contents if c.get("sfx") and (c.get("translated") or "").strip()]
    rot = {c.get("id") for c in sfx if c.get("pos_rot")}   # 돌린 상자(12-03)는 감싸는 상자끼리 겹쳐도 중복으로 빼지 않는다
    kept = {c.get("id") for c in dedup([c for c in sfx if c.get("id") not in rot], text_mask(original, erased))} | rot
    page_key = hashlib.md5(src.tobytes()).digest()
    looks = {}
    with _lock:
        for c in sfx:
            px1, py1, px2, py2 = [int(v) for v in c["pos"]]
            bx1, by1, bx2, by2 = [int(v) for v in (c.get("mask_area") or c["pos"])]
            bx1, by1, bx2, by2 = max(0, min(bx1, px1)), max(0, min(by1, py1)), min(W, max(bx2, px2)), min(H, max(by2, py2))
            m = measure_once(page_key, page, (max(0, px1), max(0, py1), min(W, px2), min(H, py2))) if bx2 - bx1 >= 8 and by2 - by1 >= 8 else None   # SAM 2.1 마스크 → 직사각형 → 직사각형에서 색 (sfx_colors)
            if m is None:
                looks[c["id"]] = dict(keep=False)
                continue
            letter = None
            if c.get("letter") and c.get("mask") and c.get("mask_area"):   # 사람이 그린 효과음 상자: SAM 2.1 글자 마스크로 잰다 (mask 는 mask_area 크기)
                ax1, ay1 = int(c["mask_area"][0]), int(c["mask_area"][1])
                k = decode(c["mask"])
                letter = np.zeros((by2 - by1, bx2 - bx1), bool)
                letter[ay1 - by1:ay1 - by1 + k.shape[0], ax1 - bx1:ax1 - bx1 + k.shape[1]] = k[:by2 - ay1, :bx2 - ax1]
                if letter.sum() < 50:
                    letter = None
            rect = None if letter is None else min_rect(letter)   # 글자 마스크가 있으면 회전·크기를 그걸 감싸는 직사각형으로 정한다
            #기울기는 글자 상자(pos) 안의 지운 어두운 잉크로 잰다. 회전 (11-22 결정): 글자 마스크 전체가 길게 퍼진 방향(주축). 주축이 없으면 CTD 글자 줄 기울기 angle (화면은 시계 방향 + 라 부호를 뒤집는다). 둘 다 없으면 직사각형 각도
            pj = src[max(0, py1):py2, max(0, px1):px2]
            t = tilt(diff_mask(pj, out[max(0, py1):py2, max(0, px1):px2]) & (pj.mean(2) < 100)) if rect is None else rect[4]
            if letter is not None and tilt(letter):
                t = tilt(letter)
            elif c.get("angle") is not None:
                t = -float(c["angle"])
            word = c["box_word"] if c.get("group") is not None and "box_word" in c else c.get("word")   # 이은 상자는 묶음 전체 글자
            looks[c["id"]] = dict(
                keep=c.get("id") in kept,
                color="#%02x%02x%02x" % tuple(int(round(v * 255)) for v in m["color"]),
                tilt=float(t),
                stretch=float(c["stretch"]) if "stretch" in c else stretch_of(rect, word) if rect else 1.0,
                cap=letter_size(letter, word, rect) or c.get("font_size"),
                rect=None if rect is None else [rect[0] + bx1, rect[1] + by1, rect[2], rect[3]],
                area=m["area"],
            )
    return looks
