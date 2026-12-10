# >   - list_pages(): 쪽 목록과 쪽마다 상자 수, 처리됐는지를 알려 줍니다.
#     - get_page(page): 그 쪽의 상자 전부를 돌려줍니다. 상자마다 번호, 자리, 원문, 번역문, 대사인지 효과음인지가 들어
#   있습니다.
#     - view_page(page, 종류, 자를 자리): 쪽 그림을 보여 줍니다. 원본·지운 그림·번역된 그림 중에 고르고, 일부만 확대해서 볼
#   수도 있습니다. 에이전트가 결과를 눈으로 확인하려면 꼭 필요합니다.
#     - find_missed(page): 탐지기가 놓친 글자를 찾아 상자를 추가합니다. 지금의 Auto detect입니다.
#     - add_box(page, 자리) / delete_box(page, 번호): 상자를 추가하고, 지우면서 원본으로 되돌립니다.
#     - process(pages, 대사, 효과음): PROCESS를 돌립니다. 새 상자만 읽고 번역하는 것도 이걸로 됩니다.
#     - set_translation(page, 번호, 글): 번역문을 고칩니다.
#
#     그다음에 넣을 것
#
#     - set_style(page, 번호들, 폰트·크기·색·테두리): 글자 모양을 바꿉니다.
#     - move_box(page, 번호, 자리·크기·각도): 글자 자리를 옮기고, 키우고, 돌립니다.
#     - set_direction(page, 번호, 가로·세로): Direction 버튼입니다.
#     - erase(page, 번호들, 모델): Erase 버튼입니다.
#     - render(page, 번호들, 방식): Render 버튼입니다.
#     - link_boxes(page, 번호들): 나뉜 글자를 한 단어로 잇습니다.
#     - export(pages): 내보내기입니다.
#   구현할 함수들


# ● meta는 project.json을 읽은 값으로, 프로젝트 하나의 내용 전부가 들어 있습니다.
#   - name: 프로젝트 이름입니다.
#   - created, updated: 만든 때와 마지막으로 바뀐 때입니다.
#   - pages: 쪽 목록입니다. 순서대로 들어 있고, 한 칸이 {"file": "0001_4-Koma_EP1.webp", "name": "4-Koma_EP1.webp"}입니다.
#     file은 프로젝트 안의 파일 이름이고 name은 원래 파일 이름입니다.
#   - contents: {파일 이름: [상자, 상자, ...]}입니다. 탐지한 쪽만 들어 있습니다.
#   - erased: 지운 그림이 있는 쪽의 파일 이름 목록입니다.
#
#   상자 하나에는 이런 값이 들어 있습니다.
#
#   {
#     "id": 0,                           # 상자 번호
#     "pos": [596, 560, 658, 690],       # 글자 상자 [왼쪽, 위, 오른쪽, 아래]
#     "word": "...",                     # 읽은 원문
#     "translated": "...",               # 번역문
#     "font_size": 20,                   # 원본 글자 크기
#     "angle": 0,                        # 기울기
#     "color": "#000000",                # 원본 글자색
#     "bubble": [568, 548, 692, 721],    # 말풍선 자리 (말풍선 밖이면 없음)
#     "mask": "(긴 글자)",                # 글자 마스크. 지울 때 씁니다
#     "bubble_mask": "(긴 글자)",         # 말풍선 마스크
#     "mask_area": [...], "bubble_area": [...], "stroke": None, "thick": 4.17, "page": 1
#   }


import io, os, base64
import numpy as np
from PIL import Image
from projects import load_meta, project_dir, censor_of



#프로젝트이름을 찾고 페이지별로 박스개수랑 지웠는지 유무를 리턴

def list_pages(name):
    meta = load_meta(project_dir(name))
    tmp=[]
    for page,f in enumerate(meta["pages"],start=1):
        page_name = f["file"]
        box_cnt = len(meta["contents"].get(page_name,{}))
        tmp.append({"page":page, "box_cnt":box_cnt, "erased":page_name in meta["erased"]})
    return tmp








def get_page(name, page):
    meta= load_meta(project_dir(name))
    if not 1<=page<=len(meta["pages"]):
        raise ValueError(f"page must be 1..{len(meta['pages'])}, got {page}")
    file_name = meta["pages"][page-1].get("file","")
    boxes = meta["contents"].get(file_name,[])
    return [{"id": c["id"],
             "pos": c["pos"],  # [왼쪽, 위, 오른쪽, 아래]
             "word": c.get("word", ""),  # 원문
             "translated": c.get("translated", ""),  # 번역문
             "sfx": bool(c.get("sfx")),  # 효과음인지
             "mask": "painted" if c.get("mask") and c.get("wand") else "auto" if c.get("mask") else "none",  # 글자 마스크: 에이전트가 칠함(paint_mask) / OCR 때 RF-DETR 가 만듦 / 없음 (12-09)
             **({"group": c["group"], "order": c.get("order")} if c.get("group") is not None else {}),  # 이은 상자: 묶음 번호 · 묶음 안 순서 (12-03)
             **({"rotate": c["pos_rot"]} if c.get("pos_rot") else {})}  # 돌린 상자: pos 를 그 가운데를 축으로 시계 방향으로 돌린 각도 (12-03)
            for c in boxes]




def view_page(name, page, kind="original",crop=None):
    d = project_dir(name)
    meta = load_meta(d)
    if not 1 <= page <= len(meta["pages"]):
        raise ValueError(f"page must be 1..{len(meta['pages'])}, got {page}")
    file = meta["pages"][page - 1]["file"]

    if kind == "original":
        path = os.path.join(d, "pages", file)  # 원본 그림
    elif kind == "erased":
        if file not in meta["erased"]:
            raise ValueError(f"page {page} has no erased image yet. Run process on it first.")
        path = os.path.join(d, "erased", file + ".png")

    else:
        raise ValueError('kind must be "original" or "erased"')
    img = Image.open(path).convert("RGB")
    hidden = censor_of(d, file)   # 검열 붓으로 가린 자리는 회색으로 칠해서 보여 준다 (12-03)
    if hidden is not None:
        import numpy as np
        a = np.array(img)
        a[hidden[:a.shape[0], :a.shape[1]]] = (128, 128, 128)
        img = Image.fromarray(a)
    if crop:
        img = img.crop(crop)
    s= min(2, 1568/max(img.size))
    img = img.resize((round(img.width*s), round(img.height*s)), Image.LANCZOS)   # 크기는 (폭, 높이) 한 묶음으로 준다
    buf = io.BytesIO()
    img.save(buf,format="JPEG",quality=90)
    return buf.getvalue()


#──────────────────────────────── 고치는 함수들 (12-01) ────────────────────────────────
#채팅으로 시킬 세 가지에 필요한 것:
#  탐지상자 확인: add_boxes(에이전트가 view_page 로 그림을 보고 빠진 글자의 자리를 줘서 추가) · delete_boxes(빼고 원본으로) · read_boxes(새 상자 읽기)
#  번역:          set_translations(번역문 넣기. 번역 자체는 에이전트가 get_page 의 원문을 보고 한다) · set_words(잘못 읽힌 원문 고치기)
#  잇기:          link_boxes(나뉜 글자를 한 단어로 잇기, 12-03)
#  지우기:        erase(고른 상자를 다시 지운다)
#
#모두 project.json 을 읽고 고쳐 쓴다. 주의: 앱 화면이 그 프로젝트를 열어 두고 있으면 화면은 바뀐 것을 모르고,
#화면이 자기 값을 저장하는 순간(무언가 바꾼 0.8초 뒤) 여기서 고친 것이 덮어써진다. 채팅을 붙일 때 "에이전트가 끝나면 화면이 프로젝트를 다시 불러온다"를 넣어야 한다
from projects import save_meta, project_lock

STYLE = ("color_set", "stroke_set", "edge_set", "font", "size", "move")     # 사용자가 고친 모양. 상자를 다시 읽어도 남긴다
OCR_KEYS = ("id", "pos", "pos_rot", "bubble", "bubble_area", "bubble_mask", "user", "sfx", "group", "order")   # 읽을 때 보내는 값 (화면의 read_boxes 와 같다)


#쪽 번호 → 파일 이름 (범위를 벗어나면 에이전트가 읽고 고칠 수 있게 이유를 적는다)
def _file(meta, page):
    if not 1 <= page <= len(meta["pages"]):
        raise ValueError(f"page must be 1..{len(meta['pages'])}, got {page}")
    return meta["pages"][page - 1]["file"]


#읽기·지우기 모델. 아직 안 올렸으면 여기서 올리고 끝날 때까지 기다린다 (처음 한 번만 몇 초. 앱에서 PROCESS 를 누를 때 하는 준비와 같은 일)
def _models():
    import time
    from Process import setup
    setup.prepare()
    while setup.status["state"] == "working":
        time.sleep(0.2)
    if not setup.ready():
        raise RuntimeError(f"AI models could not be loaded: {setup.status['text'] or 'unknown error'}")
    from Process import detect_ocr, inpaint
    return detect_ocr, inpaint


#번호로 상자를 고른다. 없는 번호가 있으면 있는 번호를 알려 준다
def _pick(boxes, ids):
    have = {c["id"] for c in boxes}
    missing = [i for i in ids if i not in have]
    if missing:
        raise ValueError(f"no box with id {missing} on this page. Existing ids: {sorted(have)}")
    return [c for c in boxes if c["id"] in ids]


#지운 그림을 저장하고 "지운 그림이 있는 쪽" 목록에 올린다 (임시 파일에 쓰고 바꿔치기)
def _save_erased(d, meta, file, image):
    os.makedirs(os.path.join(d, "erased"), exist_ok=True)
    path = os.path.join(d, "erased", file + ".png")
    image.save(path + ".tmp", format="PNG")
    os.replace(path + ".tmp", path)
    if file not in meta.setdefault("erased", []):
        meta["erased"].append(file)


#상자를 추가한다. positions = [[왼쪽, 위, 오른쪽, 아래], ...] (get_page 의 pos 와 같은 원본 픽셀 좌표). 손으로 그린 상자와 같은 모양으로 들어간다
#돌려주는 것: 새 상자의 번호와 자리. 아직 읽지 않은 상자라 원문이 없다 → read_boxes 를 부른다
def add_boxes(name, page, positions):
    d = project_dir(name)
    with project_lock(name):
        meta = load_meta(d)
        file = _file(meta, page)
        W, H = Image.open(os.path.join(d, "pages", file)).size
        boxes = meta.setdefault("contents", {}).setdefault(file, [])
        next_id = max((c["id"] for c in boxes), default=-1) + 1
        added = []
        for p in positions:
            a, b, c2, e = (int(round(v)) for v in p)
            x0, y0, x1, y1 = max(0, min(a, c2)), max(0, min(b, e)), min(W, max(a, c2)), min(H, max(b, e))
            if x1 - x0 < 4 or y1 - y0 < 4:
                raise ValueError(f"box {list(p)} is too small or outside the page ({W}x{H})")
            boxes.append({"id": next_id, "pos": [x0, y0, x1, y1], "word": "", "page": 1, "bubble": None, "user": True, "sfx": True, "unerased": True})   # unerased = 읽어도 아직 안 지운 상자 (12-10): PROCESS 가 이 상자를 더 지우고 표시를 뗀다
            added.append({"id": next_id, "pos": [x0, y0, x1, y1]})
            next_id += 1
        save_meta(d, meta)
    return added


#상자를 읽는다 (원문 · 글자 마스크 · 글자 크기 · 색). ids 를 안 주면 아직 안 읽은 상자(마스크가 없는 상자) 전부
#돌려주는 것: 읽은 상자의 번호와 원문. 탐지기가 잡은 상자인데 글자가 안 읽히면 그 상자는 빠진다 (화면과 같은 규칙)
def read_boxes(name, page, ids=None, ocr="hayai"):
    detect_ocr, _ = _models()
    d = project_dir(name)
    meta = load_meta(d)
    file = _file(meta, page)
    boxes = meta.get("contents", {}).get(file, [])
    targets = _pick(boxes, ids) if ids else [c for c in boxes if not c.get("mask") or c.get("unread")]
    if not targets:
        return []
    #Agent detect 상자(agent)는 원문을 같이 보낸다 → 글자는 안 읽고 그 원문을 쓰며 마스크·색·크기만 잰다 (화면의 read_ocr 과 같다, 12-03)
    #에이전트가 칠한 마스크(wand)도 같이 보낸다 → 그 마스크를 그대로 쓴다 (12-09)
    send = [{**{k: c[k] for k in OCR_KEYS if k in c}, **({"agent": True, "word": c["word"]} if c.get("agent") else {}),
             **({"wand": True, "mask": c["mask"], "mask_area": c["mask_area"], **({"mask_kind": "text"} if c.get("mask_kind") == "text" else {})} if c.get("wand") and c.get("mask") else {})} for c in targets]
    res = detect_ocr.ocr_boxes(Image.open(os.path.join(d, "pages", file)), send, ocr)
    got = {r["id"]: r for r in res}
    want = {c["id"] for c in targets}
    with project_lock(name):   # 읽는 동안 바뀌었을 수 있으니 다시 불러와 그 상자들만 바꾼다
        meta = load_meta(d)
        out = []
        for c in meta.get("contents", {}).get(file, []):
            if c["id"] not in want:
                out.append(c)
            elif c["id"] in got:
                r = got[c["id"]]
                keep = {k: c[k] for k in STYLE if k in c}
                if c.get("unerased") or ((not c.get("mask") or c.get("unread")) and not c.get("wiped")):   # 여기서 처음 읽은 상자는 아직 안 지웠다 (CHAT 은 읽기만 한다)
                    keep["unerased"] = True
                if c.get("translated") and c.get("word") == r.get("word"):   # 원문이 그대로면 번역도 그대로
                    keep["translated"] = c["translated"]
                out.append({**r, **keep})
        meta.setdefault("contents", {})[file] = out
        save_meta(d, meta)
    #mask = "none": 사용자·CHAT 이 넣은 상자인데 RF-DETR 후보(0.1 이상)가 없어 글자 마스크를 못 만든 것 (상자 전체를 지우게 된다) → 에이전트가 그 상자만 칠한다 (12-09)
    bare = {c["id"] for c in targets if c.get("sfx")} - {r["id"] for r in res if r.get("letter")}
    return [{"id": r["id"], "word": r.get("word", ""), **({"mask": "none"} if r["id"] in bare else {})} for r in res]


#번역문을 넣는다. translations = {상자 번호: 번역문}. 돌려주는 것: 바꾼 상자 수
def set_translations(name, page, translations):
    d = project_dir(name)
    with project_lock(name):
        meta = load_meta(d)
        file = _file(meta, page)
        boxes = meta.get("contents", {}).get(file, [])
        texts = {int(k): v for k, v in translations.items()}   # JSON 으로 오면 번호가 글자다
        for c in _pick(boxes, list(texts)):
            #에이전트는 그리지 않는다 (12-03 사용자 결정): 아직 안 그려진 상자(번역문이 없었거나 hold)는 hold 로 두고, 사용자가 Render · PROCESS 를 누를 때 그린다.
            #  이미 그려져 있던 상자(번역검수)는 번역문만 바뀐다
            new = c.get("hold") or not (c.get("translated") or "").strip()
            c["translated"] = texts[c["id"]]
            if new:
                c["hold"] = True
            if c.get("group") is not None and (c.get("order") or 1) == 1:   # 이은 묶음의 첫 상자 = 묶음 전체 번역문 → 상자들에 나눈다 (화면의 applyTranslations 와 같다)
                c["groupText"] = texts[c["id"]]
                for o in boxes:
                    if o.get("group") == c["group"] and new:
                        o["hold"] = True
                _split_group(boxes, c["group"])
        save_meta(d, meta)
    return len(texts)


#이은 상자: 첫 상자의 묶음 번역문을 상자 넓이 비율대로 글자를 나눠 순서대로 각 상자에 넣는다 (화면의 splitGroups 와 같다)
def _split_group(boxes, g):
    grp = sorted((c for c in boxes if c.get("group") == g), key=lambda c: c.get("order") or 0)
    chars = list("".join((grp[0].get("groupText") or "").split()))
    if len(grp) < 2 or not chars:
        return
    w = [max(1, (c["pos"][2] - c["pos"][0]) * (c["pos"][3] - c["pos"][1])) for c in grp]
    raw = [len(chars) * x / sum(w) for x in w]
    n = [int(r) for r in raw]
    for i in sorted(range(len(n)), key=lambda i: raw[i] - n[i], reverse=True)[:len(chars) - sum(n)]:   # 남은 글자는 소수점 아래가 큰 상자부터
        n[i] += 1
    while len(chars) >= len(grp) and 0 in n:   # 글자가 상자 수 이상이면 빈 상자가 없게
        n[n.index(max(n))] -= 1
        n[n.index(0)] += 1
    k = 0
    for c, m in zip(grp, n):
        c["translated"] = "".join(chars[k:k + m])
        k += m


#탐지 상자를 돌린다 (그림 위 주황 상자의 둥근 손잡이와 같다, 12-03). boxes = [{"id": 번호, "angle": 도(시계 방향 +, 0 = 똑바로), "pos": [x0, y0, x1, y1](주면 돌리기 전 상자도 바꾼다)}]
#  원문·번역·마스크는 그대로 두고, 읽기·지우기·Codex·그리기가 돌린 상자 안만 쓴다. 옛 자리로 그린 Codex 그림(art)은 뺀다. 돌려주는 것: 바꾼 상자 수
def rotate_boxes(name, page, boxes):
    d = project_dir(name)
    with project_lock(name):
        meta = load_meta(d)
        file = _file(meta, page)
        W, H = Image.open(os.path.join(d, "pages", file)).size
        have = meta.get("contents", {}).get(file, [])
        by = {c["id"]: c for c in _pick(have, [int(b["id"]) for b in boxes])}
        for b in boxes:
            c = by[int(b["id"])]
            if b.get("pos") is not None:
                x0, y0, x1, y1 = (float(v) for v in b["pos"])
                x0, x1, y0, y1 = min(x0, x1), max(x0, x1), min(y0, y1), max(y0, y1)
                if x1 - x0 < 4 or y1 - y0 < 4 or (x0 + x1) / 2 < 0 or (x0 + x1) / 2 > W or (y0 + y1) / 2 < 0 or (y0 + y1) / 2 > H:
                    raise ValueError(f"box {list(b['pos'])} is too small or outside the page ({W}x{H})")
                c["pos"] = [round(x0), round(y0), round(x1), round(y1)]
            a = ((float(b.get("angle") or 0) + 180) % 360) - 180
            if abs(a) < 0.5:
                c.pop("pos_rot", None)
            else:
                c["pos_rot"] = round(a, 1)
            c.pop("art", None)
        save_meta(d, meta)
    return len(boxes)


#쪽을 원본 이미지로 초기화한다 (도구 줄의 둥근 화살표와 같다, 12-03): 상자 전부와 지운 그림을 버린다. 검열 붓 자리는 그대로. 돌려주는 것: 버린 상자 수
def reset_page(name, page):
    d = project_dir(name)
    with project_lock(name):
        meta = load_meta(d)
        file = _file(meta, page)
        n = len(meta.get("contents", {}).pop(file, []))
        for kind in ("erased", "gpt"):   # Send GPT 그림도 버린다 (12-04)
            path = os.path.join(d, kind, file + ".png")
            if os.path.isfile(path):
                os.remove(path)
            if file in meta.get(kind, []):
                meta[kind].remove(file)
        save_meta(d, meta)
    return n


#나뉜 글자를 한 단어로 잇는다 (도구 줄의 잇기와 같다, 12-03). ids = 읽는 순서대로 2개 이상
#  이은 상자는 다시 읽어야 해서 원문·번역·마스크를 비운다 → read_boxes 가 묶음을 한 단어로 읽어 첫 상자에 넣는다. 이미 다른 묶음에 있던 상자는 그 묶음에서 빠진다
#돌려주는 것: 묶음 번호와 순서대로의 상자 번호
def link_boxes(name, page, ids):
    ids = list(dict.fromkeys(int(i) for i in ids))
    if len(ids) < 2:
        raise ValueError("give at least 2 box ids, in reading order")
    d = project_dir(name)
    with project_lock(name):
        meta = load_meta(d)
        file = _file(meta, page)
        boxes = meta.get("contents", {}).get(file, [])
        _pick(boxes, ids)

        def fresh(c):
            c["word"] = ""
            for k in ("translated", "groupText", "mask"):
                c.pop(k, None)
        for g in {c.get("group") for c in boxes if c["id"] in ids and c.get("group") is not None}:   # 원래 묶음에서 빼고 남은 순서를 다시 매긴다. 하나만 남으면 푼다
            rest = sorted((c for c in boxes if c.get("group") == g and c["id"] not in ids), key=lambda c: c.get("order") or 0)
            for k, c in enumerate(rest):
                fresh(c)
                if len(rest) < 2:
                    c.pop("group", None); c.pop("order", None)
                else:
                    c["order"] = k + 1
        g = max((c.get("group") or 0 for c in boxes), default=0) + 1
        by = {c["id"]: c for c in boxes}
        for k, i in enumerate(ids):
            fresh(by[i])
            by[i]["group"], by[i]["order"] = g, k + 1
        save_meta(d, meta)
    return {"group": g, "ids": ids}


#원문을 고쳐 쓴다 (글자 읽기가 틀렸을 때. 에이전트가 그림을 보고 읽은 글을 넣는다). words = {상자 번호: 원문}. 번역·자리·마스크는 그대로 둔다. 돌려주는 것: 바꾼 상자 수
def set_words(name, page, words):
    d = project_dir(name)
    with project_lock(name):
        meta = load_meta(d)
        file = _file(meta, page)
        boxes = meta.get("contents", {}).get(file, [])
        texts = {int(k): v for k, v in words.items()}
        for c in _pick(boxes, list(texts)):
            c["word"] = texts[c["id"]]
            if not c.get("mask") or c.get("unread"):   # 안 읽은 상자 (마스크가 없거나, 에이전트가 마스크만 칠해 둔 상자)
                c["agent"] = True   # 안 읽은 상자에 에이전트가 원문을 넣었다 (Agent detect, 12-02) → PROCESS 가 OCR 하지 않는다
                c["hold"] = True    # 원문·번역만 채우고 그리지는 않는다. PROCESS 나 Render 를 누르면 화면이 뗀다
                c["unerased"] = True   # 아직 안 지운 상자 (12-10)
                _size(c)
        save_meta(d, meta)
    return len(texts)


#──────────────────────────────── 글자 마스크 칠하기 (12-09) ────────────────────────────────
#에이전트가 붓으로 칠한다 (12-09 사용자 결정. 점을 찍어 같은 색을 고르는 방식은 에이전트가 몇 픽셀씩 빗나가 글자를 못 맞혀서 뺐다):
#  paint_mask = 선을 따라 굵기만큼 칠해 그 상자의 마스크에 더한다, erase_mask = 같은 모양으로 뺀다, clear_mask = 모두 걷어 낸다. 상자로 자르지 않는다


#상자의 마스크를 쪽 크기로
def _mask_of(c, W, H):
    m = np.zeros((H, W), bool)
    if c.get("mask") and c.get("mask_area"):
        x0, y0 = int(c["mask_area"][0]), int(c["mask_area"][1])
        k = np.array(Image.open(io.BytesIO(base64.b64decode(c["mask"]))).convert("L")) > 127
        if k.all():   # 상자 전체를 칠한 마스크 (RF-DETR 후보가 없던 상자) = 글자 마스크가 없는 것. 칠하면 칠한 것만 남는다
            return m
        k = k[:H - y0, :W - x0]
        m[y0:y0 + k.shape[0], x0:x0 + k.shape[1]] = k
    return m


#글자 크기 (12-09 사용자 결정. 사용자·CHAT 이 넣은 상자 = 효과음 모양): 글자 모양 마스크가 있으면 마스크로(효과음 방식 = 마스크를 감싸는 직사각형 ÷ 글자 수),
#없으면 상자와 글자 수로 = 긴 변 ÷ 글자 수 의 80%, 그것이 짧은 변보다 크면 짧은 변. 예) 300×100 에 5글자 → 60 의 80% = 48px. 글자가 없으면 안 잰다
def _size(c):
    n = sum(not ch.isspace() for ch in c.get("word") or "")
    if n and c.get("sfx"):
        size = 0
        if c.get("wand") and c.get("mask"):
            from Process.sfx_style import letter_size
            size = letter_size(np.array(Image.open(io.BytesIO(base64.b64decode(c["mask"]))).convert("L")) > 127, c["word"])
        if not size:
            w, h = c["pos"][2] - c["pos"][0], c["pos"][3] - c["pos"][1]
            one = max(w, h) / n
            size = round(0.8 * one if one < min(w, h) else min(w, h))
        c["font_size"] = size
    _grow(c)


#지울 때 넓힐 반경: 글자 크기의 20%(효과음) · 40%(대사) (detect_ocr.GROW 와 같게). 글자 크기를 아직 모르면 안 적는다
def _grow(c):
    if c.get("wand") and c.get("mask") and c.get("font_size"):
        c["grow"] = max(1, int(c["font_size"] * (0.40 if c.get("mask_kind") == "text" or not c.get("sfx") else 0.20) + 0.5))   # 대사 후보의 마스크는 40%, 효과음 후보 · 붓으로 칠한 것은 20%


#쪽 크기 마스크를 상자에 적는다. 비면 마스크를 뺀다 (안 읽은 상자로 돌아간다)
#unread = 아직 안 읽은 상자에 마스크만 칠해 둔 것: 화면의 PROCESS · Render 와 read_boxes 가 마스크 없는 상자처럼 읽는다 (읽으면 이 표시는 사라진다)
def _set_mask(c, m):
    fresh = not c.get("mask") or c.get("unread")
    if not m.any():
        for k in ("mask", "mask_area", "letter", "grow", "wand", "unread", "mask_kind"):
            c.pop(k, None)
        _size(c)   # 마스크가 없어졌다 → 상자와 글자 수로
        return
    ys, xs = np.nonzero(m)
    x0, y0, x1, y1 = int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1
    buf = io.BytesIO()
    Image.fromarray(m[y0:y1, x0:x1].astype(np.uint8) * 255).save(buf, format="PNG")
    c["mask_area"], c["mask"], c["wand"] = [x0, y0, x1, y1], base64.b64encode(buf.getvalue()).decode(), True
    if c.get("sfx"):
        c["letter"] = True   # 글자 모양 그대로인 마스크 → 효과음 색·회전·크기를 이 마스크로 잰다
    if fresh:
        c["unread"] = True
    _size(c)   # 마스크가 생겼다(바뀌었다) → 마스크로


def _wand_box(name, page, box_id):
    d = project_dir(name)
    meta = load_meta(d)
    file = _file(meta, page)
    return d, meta, file, _pick(meta.get("contents", {}).get(file, []), [box_id])[0]


#붓 자국: lines = [[[x, y], [x, y], ...], ...] (원본 픽셀, 선 하나 = 점들을 차례로 이은 것, 점 하나면 동그란 점), width = 붓 굵기(원본 픽셀)
def _strokes(W, H, lines, width):
    import cv2
    t = max(1, int(round(width)))
    m = np.zeros((H, W), np.uint8)
    for line in lines:
        pts = [(int(round(p[0])), int(round(p[1]))) for p in line]
        if not pts:
            raise ValueError("a line needs at least one point")
        cv2.circle(m, pts[0], t // 2, 1, -1)
        for a, b in zip(pts, pts[1:]):
            cv2.line(m, a, b, 1, t)
    return m > 0


#붓으로 칠하거나(add=True) 지운다. 돌려주는 것: 마스크 픽셀 수와 이번에 바뀐 픽셀 수
def _brush(name, page, box_id, lines, width, add):
    if not width > 0:
        raise ValueError("width must be above 0")
    with project_lock(name):
        d, meta, file, c = _wand_box(name, page, box_id)
        W, H = Image.open(os.path.join(d, "pages", file)).size
        m = _mask_of(c, W, H)
        k = _strokes(W, H, lines, width)
        changed = int((k & ~m).sum() if add else (k & m).sum())
        m = m | k if add else m & ~k
        _set_mask(c, m)
        save_meta(d, meta)
    return {"mask_pixels": int(m.sum()), "added" if add else "removed": changed}


def paint_mask(name, page, box_id, lines, width):
    return _brush(name, page, box_id, lines, width, True)


def erase_mask(name, page, box_id, lines, width):
    return _brush(name, page, box_id, lines, width, False)


#Agent detect (12-09 사용자 결정): 마스크 없는 상자에 RF-DETR 0.1 후보의 마스크를 먼저 칠해 둔다 (사용자가 그린 상자를 PROCESS · Erase 할 때와 같은 셈).
#에이전트는 그 마스크를 고치기만 한다. 후보가 없는 상자는 그대로 둔다 (에이전트가 처음부터 칠한다). 돌려주는 것: 마스크가 생긴 상자 번호들
def auto_mask(name, page, ids):
    detect_ocr, _ = _models()
    from Process import rotbox
    d = project_dir(name)
    done = []
    with project_lock(name):
        meta = load_meta(d)
        file = _file(meta, page)
        todo = [c for c in meta.get("contents", {}).get(file, []) if c["id"] in ids and not c.get("mask")]
        if not todo:
            return done
        image = Image.open(os.path.join(d, "pages", file)).convert("RGB")
        W, H = image.size
        cands = detect_ocr.rf_page(image)
        for c in todo:
            r = rotbox.rot(c)
            pos = rotbox.bbox(c["pos"], r, W, H) if r else (max(0, int(c["pos"][0])), max(0, int(c["pos"][1])), min(W, int(c["pos"][2])), min(H, int(c["pos"][3])))
            m, kind = detect_ocr.rf_mask(cands, c, pos)
            if m is None:
                continue
            full = np.zeros((H, W), bool)
            full[pos[1]:pos[3], pos[0]:pos[2]] = m
            if r:   # 돌린 상자 밖의 마스크는 버린다
                full &= rotbox.inside(c["pos"], r, H, W)
            if full.any():
                if kind == "text":
                    c["mask_kind"] = "text"   # 대사 후보에서 온 마스크: 넓히기 40% (PROCESS · read_boxes 와 같게)
                _set_mask(c, full)
                done.append(c["id"])
        if done:
            save_meta(d, meta)
    return done


#그 상자의 마스크를 모두 걷어 낸다 (마스크 없는 상자가 된다)
def clear_mask(name, page, box_id):
    with project_lock(name):
        d, meta, file, c = _wand_box(name, page, box_id)
        W, H = Image.open(os.path.join(d, "pages", file)).size
        _set_mask(c, np.zeros((H, W), bool))
        save_meta(d, meta)
    return {"mask_pixels": 0}


#상자를 (다시) 지운다. ids 를 안 주면 읽은 상자(마스크 있는 상자) 전부. model = "lama" 또는 "flux"
#이미 지운 그림이 있으면 그 상자 자리만 원본으로 되돌린 뒤 그 위에 다시 지운다 (TEXT 칸의 Erase 버튼과 같다, 12-03):
#  마스크가 없는 상자(Agent detect 상자 등)는 상자 전체를 지우고, 지운 상자에는 wiped 를 적는다 (빼면 그 자리를 원본으로 되돌리려고). 돌려주는 것: 지운 상자 수
def erase(name, page, ids=None, model="lama"):
    #모델은 에이전트가 그림을 보고 스스로 고른다: lama = 빠름(기본), flux = 느리지만 그림 위 글자를 더 깨끗이
    if model not in ("lama", "flux"):
        raise ValueError('model must be "lama" or "flux"')
    _, inpaint = _models()
    if model == "flux":
        from Process import flux
        st = flux.prepare()
        if st.get("state") != "ready":
            raise RuntimeError(f"FLUX is not ready yet ({st.get('state')}). Try again later or use lama.")
    d = project_dir(name)
    with project_lock(name):
        meta = load_meta(d)
        file = _file(meta, page)
        boxes = meta.get("contents", {}).get(file, [])
        targets = _pick(boxes, ids) if ids else [c for c in boxes if c.get("mask")]
        if not targets:
            raise ValueError("nothing to erase: this page has no read boxes. Give the box ids to erase.")
        original = Image.open(os.path.join(d, "pages", file))
        base = original
        if file in meta.get("erased", []):
            base = inpaint.restore(original, Image.open(os.path.join(d, "erased", file + ".png")), targets)
        out = inpaint.inpaint_lama(base, targets, tile=2048 if model == "flux" else None, model=model, original=original)   # FLUX 는 상자를 안 쪼개게 조각을 크게. 마스크가 없는 상자는 원본에서 글자 마스크를 만들고(12-09), 후보가 없으면 상자 전체
        for c in targets:
            c["wiped"] = True
            c.pop("unerased", None)
        _save_erased(d, meta, file, out)
        save_meta(d, meta)
    return len(targets)


#상자를 뺀다. 이미 지운 상자(마스크가 있거나 erase 로 지운 상자)는 그 자리를 원본 그림으로 되돌린다 (TEXT 칸의 Delete, + 도구의 휴지통과 같은 일). 돌려주는 것: 뺀 상자 수
def delete_boxes(name, page, ids):
    d = project_dir(name)
    with project_lock(name):
        meta = load_meta(d)
        file = _file(meta, page)
        boxes = meta.get("contents", {}).get(file, [])
        gone = _pick(boxes, ids)
        erased = [c for c in gone if c.get("mask") or c.get("wiped")]
        if erased and file in meta.get("erased", []):
            _, inpaint = _models()
            back = inpaint.restore(Image.open(os.path.join(d, "pages", file)), Image.open(os.path.join(d, "erased", file + ".png")), erased)
            _save_erased(d, meta, file, back)
        meta["contents"][file] = [c for c in boxes if c["id"] not in ids]
        save_meta(d, meta)
    return len(gone)
