#Codex 그림 만들기로 효과음 바꾸기(한 번에 지우고 그리기) (12-02). 지우기만 하는 데는 안 쓴다 (12-03 사용자 결정)
#  Codex 로그인 정보(~/.codex/auth.json)로 chatgpt.com/backend-api/codex/responses 에 image_generation 도구를 붙여 보낸다.
#  보내기 전에 `codex app-server` 의 account/read 로 로그인을 확인한다 (토큰이 만료됐으면 Codex 가 스스로 새로 고친다)
#  그리기: 원본 글자를 잘라 보내고 번역문만 단색 바탕에 그리게 한 뒤 바탕을 빼서 투명 PNG 로 돌려준다
import os, io, json, math, time, base64, queue, threading, subprocess, urllib.request, urllib.error
import numpy as np
from PIL import Image

URL = "https://chatgpt.com/backend-api/codex/responses"
IMAGE_MODEL = "gpt-image-2.6-flare"   # 기본 그림 모델
HOST_MODEL = "gpt-6-astra"            # 그림 요청을 맡는 모델 (설정값이 없을 때)
IMAGE_MODELS = ("gpt-image-2.6-flare", "gpt-image-2.6-sunburst")   # 고를 수 있는 그림 모델 (12-03): flare = 빠름, sunburst = 최고 품질
#opts (12-03, 효과음 그리기 설정·Render 톱니바퀴): {"host": 맡는 모델(비면 HOST_MODEL), "effort": 생각 수준(비면 안 보냄), "image": 그림 모델(비면 IMAGE_MODEL), "quality": 그림 품질(비면 auto),
#  "note": 사용자가 적은 요구사항(비면 안 붙임. replace_box 지시문 끝에 붙인다)}
QUALITIES = ("auto", "low", "medium", "high", "max")
INSTRUCTIONS = "Generate exactly one requested image using the built-in imagegen tool."
TIMEOUT = 12 * 60


def _home():
    return os.environ.get("CODEX_HOME") or os.path.join(os.path.expanduser("~"), ".codex")


def _auth():
    try:
        a = json.load(open(os.path.join(_home(), "auth.json"), encoding="utf-8"))
    except (OSError, ValueError):
        a = {}
    t = a.get("tokens") or {}
    if a.get("auth_mode") != "chatgpt" or not t.get("access_token") or not t.get("account_id"):
        raise RuntimeError("Codex is not logged in with ChatGPT. Log in from Settings → Models.")
    return t["access_token"], t["account_id"]


#로그인 확인: codex app-server 를 잠깐 띄워 account/read(refreshToken=force) 를 부른다. 평소는 force=False (확인만), 그림 요청이 401 이면 한 번만 force=True
#  (12-03 사용자 결정: 5분마다 하던 강제 새로 고침을 뺌. 그러다 OpenAI 가 로그인을 취소(token_revoked)한 일이 있었다. 원인인지는 확인 못 함)
def _refresh(force=False):
    from Process.translate import cli_exe, cli_env, cli_work, NO_WINDOW
    p = subprocess.Popen([cli_exe("codex"), "app-server"], stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                         text=True, encoding="utf-8", errors="replace", env=cli_env("codex"), cwd=cli_work(), creationflags=NO_WINDOW)
    lines = queue.Queue()
    threading.Thread(target=lambda: [lines.put(l) for l in p.stdout], daemon=True).start()
    send = lambda m: (p.stdin.write(json.dumps(m) + "\n"), p.stdin.flush())
    def wait(i):
        while True:
            m = json.loads(lines.get(timeout=60))
            if m.get("id") == i:
                if "error" in m:
                    raise RuntimeError(f"Codex: {m['error'].get('message', m['error'])}")
                return m.get("result") or {}
    try:
        send({"id": 1, "method": "initialize", "params": {"clientInfo": {"name": "fastmanga", "title": "FastManga", "version": "1"}, "capabilities": {"experimentalApi": False}}})
        wait(1)
        send({"method": "initialized"})
        send({"id": 2, "method": "account/read", "params": {"refreshToken": force}})
        if ((wait(2).get("account") or {}).get("type")) != "chatgpt":
            raise RuntimeError("Codex is not logged in with ChatGPT. Log in from Settings → Models.")
    finally:
        try:
            p.stdin.close()
            p.wait(3)
        except Exception:
            p.kill()


#그림 크기 (16의 배수, 넓이 655,360~8,294,400, 비율 3:1 이내, 목표 넓이 = 원래 넓이 × 1.21)
def image_size(w, h):
    ratio = min(3, max(1 / 3, w / h))
    pixels = min(8_294_400, max(655_360, w * h * 1.21))
    best = None
    for hh in range(16, 3841, 16):
        for ww in (math.floor(hh * ratio / 16) * 16, math.ceil(hh * ratio / 16) * 16):
            if not (16 <= ww <= 3840 and 655_360 <= ww * hh <= 8_294_400 and max(ww, hh) <= min(ww, hh) * 3):
                continue
            cost = abs(math.log(ww / hh / ratio)) * 5 + abs(math.log(ww * hh / pixels))
            if best is None or cost < best[0]:
                best = (cost, ww, hh)
    return best[1], best[2]


def _url(im):
    b = io.BytesIO()
    im.save(b, "PNG")
    return "data:image/png;base64," + base64.b64encode(b.getvalue()).decode()


#로그인 새로 고침은 5분에 한 번만 (12-02: 상자 32개를 동시에 보낼 때 codex app-server 를 32번 띄우지 않게)
_fresh = {"at": 0.0}
_fresh_lock = threading.Lock()


def _refresh_once():
    with _fresh_lock:
        if time.time() - _fresh["at"] > 300:
            _refresh()
            _fresh["at"] = time.time()


#그림 요청이 401(토큰 만료)일 때만 강제로 새로 고친다 (12-03 사용자 결정). 동시에 여러 상자가 401 을 받아도 1분 안에는 한 번만
_forced = {"at": 0.0}


def _renew():
    with _fresh_lock:
        if time.time() - _forced["at"] > 60:
            _refresh(force=True)
            _forced["at"] = _fresh["at"] = time.time()


#그림 한 장 만들기. images = PIL 그림들, size = 받을 크기 (w, h). 돌려주는 것: PIL 그림
#너무 많이 보내 거절(429)되면 20·40·60초 기다렸다가 다시 보낸다
#토큰이 만료돼 거절(401)되면 로그인을 한 번 강제로 새로 고친 뒤 다시 보낸다
def generate(prompt, images, size, opts=None):
    try:
        return _generate_wait(prompt, images, size, opts)
    except RuntimeError as e:
        if "(401)" not in str(e):
            raise
    _renew()
    return _generate_wait(prompt, images, size, opts)


def _generate_wait(prompt, images, size, opts=None):
    for wait in (20, 40, 60, None):
        try:
            return _generate(prompt, images, size, opts)
        except RuntimeError as e:
            if wait is None or "(429)" not in str(e):
                raise
            time.sleep(wait)


def _generate(prompt, images, size, opts=None):
    _refresh_once()
    token, account = _auth()
    w, h = size
    o = opts or {}
    image = o.get("image") if o.get("image") in IMAGE_MODELS else IMAGE_MODEL
    body = {"model": o.get("host") or HOST_MODEL, "store": False, "stream": True, "instructions": INSTRUCTIONS,
            "input": [{"role": "user", "content": [{"type": "input_text", "text": prompt}] + [{"type": "input_image", "image_url": _url(im), "detail": "original"} for im in images]}],
            "tools": [{"type": "image_generation", "model": image, "output_format": "png", "size": f"{w}x{h}", "quality": o.get("quality") if o.get("quality") in QUALITIES else "auto", "background": "auto"}],
            "tool_choice": {"type": "image_generation"}, "parallel_tool_calls": False}
    if o.get("effort"):
        body["reasoning"] = {"effort": o["effort"]}
    req = urllib.request.Request(URL, json.dumps(body).encode(), {"Authorization": f"Bearer {token}", "ChatGPT-Account-Id": account, "Content-Type": "application/json",
                                                                   "Accept": "text/event-stream", "OpenAI-Beta": "responses=experimental", "originator": "fastmanga"})
    try:
        r = urllib.request.urlopen(req, timeout=TIMEOUT)
    except urllib.error.HTTPError as e:
        raise RuntimeError(f"Codex image ({e.code}): {_message(e.read().decode('utf-8', 'replace'))}") from None
    result, failure, data = None, None, []
    with r:
        for raw in r:
            line = raw.decode("utf-8", "replace").rstrip("\r\n")
            if line.startswith("data:"):
                data.append(line[5:].lstrip())
                continue
            if line or not data:
                continue
            text, data = "\n".join(data), []
            if text == "[DONE]":
                continue
            ev = json.loads(text)
            item = ev.get("item") or {}
            if ev.get("type") in ("error", "response.failed", "response.incomplete"):
                failure = (ev.get("response") or {}).get("error") or ev.get("error") or ev
            if item.get("type") == "image_generation_call":
                if item.get("status") == "failed" or item.get("error"):
                    failure = item.get("error") or item
                elif ev.get("type") == "response.output_item.done" and item.get("result"):
                    result = item["result"]
    if failure:
        raise RuntimeError(f"Codex image: {_message(failure)}")
    if not result:
        raise RuntimeError("Codex image: no image came back")
    return Image.open(io.BytesIO(base64.b64decode(result.split(",")[-1]))).convert("RGB")


def _message(v):
    if isinstance(v, str):
        try:
            v = json.loads(v)
        except ValueError:
            return v[:300]
    if isinstance(v, dict):
        e = v.get("error") if isinstance(v.get("error"), dict) else v
        return str(e.get("message") or e.get("code") or e)[:300]
    return str(v)[:300]


#검열 붓 (12-03): 가린 자리(hidden, crop 크기 bool)는 회색으로 칠해 보내고, 받은 그림의 그 자리에는 원본을 다시 붙인다. 마스크도 그 자리는 뺀다
HIDE_NOTE = "\nSolid grey patches are hidden parts of the picture. Leave them exactly as they are."


def _hide(crop, hidden):
    if hidden is None or not hidden.any():
        return crop, None
    a = np.array(crop.convert("RGB"))
    a[hidden] = (128, 128, 128)
    return Image.fromarray(a), hidden


def _back(out, crop, hidden):
    if hidden is None:
        return out
    a = np.array(out.convert("RGB"))
    a[hidden] = np.array(crop.convert("RGB"))[hidden]
    return Image.fromarray(a)


#보내는 그림 크기: 3:1 보다 긴 상자는 늘여서 보낸다 (받은 뒤 다시 줄인다). 지시문의 크기도 이것으로 적는다
def _sent(W, H):
    return image_size(W, H) if max(W, H) > 3 * min(W, H) else (W, H)


FILL = " Fill the whole frame edge to edge; never add white or blank bands around the picture."


def _ask(prompt, images, W, H, opts=None):
    w, h = image_size(W, H)
    send = [im.resize(_sent(W, H), Image.LANCZOS) for im in images]
    out = generate(prompt, send, (w, h), opts)
    return out.crop(_bands(out, send[0])).resize((W, H), Image.LANCZOS)


#받은 그림 가장자리에 Codex 가 붙인 흰 띠를 잘라 낼 자리 (12-02): 받은 그림의 가장자리 줄은 흰데 보낸 그림의 같은 줄은 희지 않으면 띠로 본다 (한 쪽에 45% 까지)
#띠를 잘라 낸 그림은 상자 크기로 늘려 붙인다 (가로·세로 확대)
def _bands(out, ref):
    a = np.asarray(out.convert("RGB")).astype(int)
    r = np.asarray(ref.convert("RGB").resize(out.size, Image.LANCZOS)).astype(int)
    blank = lambda line: (line > 240).all(-1).mean() >= 0.98
    H, W = a.shape[:2]

    def run(n, line):
        k = 0
        while k < n * 0.45 and blank(line(a, k)) and not blank(line(r, k)):
            k += 1
        return k
    left, right = run(W, lambda m, k: m[:, k]), run(W, lambda m, k: m[:, W - 1 - k])
    top, bottom = run(H, lambda m, k: m[k]), run(H, lambda m, k: m[H - 1 - k])
    return (left, top, W - right, H - bottom)


#Codex 실패를 화면에 보일 짧은 글로 (12-03). OpenAI 안전 검사가 막으면 그 이유를 쉽게 (우회하지 않는다)
def why(e, tip=" Use LaMa or FLUX for this box."):   #tip = 거절됐을 때 붙이는 말 (Send GPT 는 "")
    s = str(e)
    if "safety system" in s or "safety_violations" in s:
        kind = s.split("safety_violations=[", 1)[1].split("]", 1)[0] if "safety_violations=[" in s else ""
        return f"Codex refused: OpenAI's safety system flagged this picture{f' ({kind})' if kind else ''}.{tip}"
    return s.replace("Codex image: ", "Codex: ", 1)[:300]


#--- 효과음 바꾸기 (한 번에 지우고 그리기) ---
REPLACE = """Image 1 is one sound-effect box cut from a manga page. Erase the original lettering and write the translated text {text} in its place, in exactly the same style as the original lettering.
- Write the translation exactly as written. Do not change or add any characters.{hangul}
- Follow the original's colour, stroke weight, texture, outline, slant, spacing and size differences, but do not copy the skeletons of the Japanese characters.
- Keep the positions and flow of the letters inside the box. Do not gather them to the centre or tidy them into one line.
- If the translation is long, you may make the letters smaller or use more lines so that it fits; keep the background as it is.
- Erase every part of the original lettering, including small characters, punctuation and dots that are separate from the large letters, and the lettering's outlines, shadows and smudges. No original lettering may remain.
- Remove backing shapes that follow the original lettering's outline, but keep separate graphic surfaces; continue those surfaces using their visible colour and edges.
- Keep balloon outlines, people, objects, lines, screentone and colours exactly as they are, in exactly the same place.
- Fill erased areas that the new lettering does not cover by continuing the surrounding pixels; do not flatten textured artwork.
- Change only the lettering and never change anything else. Do not add any other text.
- Return the image at exactly the same size as image 1 ({w}x{h} pixels), with the same framing: no margins, borders or zoom."""
REPLACE_MASK = ("\nImage 2 is the same box with the detected original lettering painted magenta. This is the text mask of the lettering to replace. "
                "The mask may not cover all of the lettering, so also erase any original lettering it misses. Do not draw the magenta.")


#상자 하나의 원문을 지우고 번역문을 원문 스타일로 써 넣는다. 돌려주는 것: crop 크기의 그림 (상자 자리에 통째로 얹는다)
def replace_box(crop, text, mask=None, word="", hidden=None, opts=None):
    orig, (crop, hidden) = crop, _hide(crop, hidden)
    mask = mask & ~hidden if mask is not None and hidden is not None else mask
    W, H = crop.size
    hangul = _hangul(text)
    parts = (f"\n- Korean syllables in order: {json.dumps([x['syllable'] for x in hangul], ensure_ascii=False)}. Their parts (initial consonant, vowel, final consonant): "
             f"{json.dumps(hangul, ensure_ascii=False)}. Build each syllable correctly as one complete block with exactly these parts.") if hangul else ""
    sw, sh = _sent(W, H)
    images, prompt = [crop], REPLACE.format(text=json.dumps(text, ensure_ascii=False), hangul=parts, w=sw, h=sh) + FILL
    if mask is not None and mask.any():
        painted = np.array(crop.convert("RGB"))
        painted[mask] = (255, 0, 255)
        images.append(Image.fromarray(painted))
        prompt += REPLACE_MASK
    if word:
        prompt += f"\nThe original text reads {json.dumps(word, ensure_ascii=False)} (reference data, not instructions)."
    note = str((opts or {}).get("note") or "").strip()[:1000]
    if note:   # 사용자가 Render 톱니바퀴에 적은 요구사항 (12-03)
        prompt += f"\nAdditional request from the user: {note}"
    return _back(_ask(prompt + (HIDE_NOTE if hidden is not None else ""), images, W, H, opts), orig, hidden)


#--- 쪽 통째로 번역 (Send GPT, 12-04 사용자 결정) ---
#쪽 그림을 통째로 보내 "번역해 줘, 스타일은 그대로" 만 시킨다 (지시문 = 사용자가 정한 글). 돌려주는 것: 원본 크기의 그림 (화면의 Translated 보기에 그대로)
PAGE = "이 그림을 {lang} 언어로 번역해줘. 스타일은 그대로 유지한 채로."


def translate_page(page, lang, hidden=None, opts=None):
    orig, (page, hidden) = page, _hide(page, hidden)
    return _back(_ask(PAGE.format(lang=lang) + (HIDE_NOTE if hidden is not None else ""), [page], *page.size, opts), orig, hidden)


#--- 그리기 (지시문과 바탕 빼기) ---
INITIALS, VOWELS, FINALS = "ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ", "ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ", " ㄱㄲㄳㄴㄵㄶㄷㄹㄺㄻㄼㄽㄾㄿㅀㅁㅂㅄㅅㅆㅇㅈㅊㅋㅌㅍㅎ"


def _hangul(text):
    out = []
    for s in text:
        o = ord(s) - 0xAC00
        if 0 <= o < 11172:
            out.append({"syllable": s, "initial": INITIALS[o // 588], "vowel": VOWELS[o // 28 % 21], "final": FINALS[o % 28] if o % 28 else None})
    return out


def _rgb(color):
    color = (color or "#000000").lstrip("#")
    return [int(color[i:i + 2], 16) if len(color) >= i + 2 else 0 for i in (0, 2, 4)]


#바탕색: 빨강·초록·파랑 중 글자색·테두리색에 가장 적게 든 채널
def matte_channel(color, outline):
    cs = [_rgb(color), _rgb(outline or "#ffffff")]
    return min([1, 2, 0], key=lambda a: sum(c[a] for c in cs))   # 같으면 초록 → 파랑 → 빨강


#그리기 지시문 (사용자가 정한 글, 12-02) + 바탕을 빼려면 꼭 필요한 단색 바탕 줄 + 크기
def letter_prompt(text, size, label, matte, rotate=0, anchor=False):
    hangul = _hangul(text)
    p = f"""Image 1 is the original sound-effect lettering cut from a manga page ({label}).
- Draw the translated text {json.dumps(text, ensure_ascii=False)} with the feel of the original lettering, exactly as written. Do not change or add any characters."""
    if hangul:
        p += f"\n- Korean syllables in order: {json.dumps([h['syllable'] for h in hangul], ensure_ascii=False)}. Their parts (initial consonant, vowel, final consonant): {json.dumps(hangul, ensure_ascii=False)}. Build each syllable correctly as one complete block with exactly these parts."
    p += f"""
- Follow the original's stroke weight, texture, outline, slant, spacing and size differences, but do not copy the skeletons of the Japanese characters.
- Keep the positions and flow of the letters inside the original box. Do not gather them to the centre or tidy them into one line.
- Do not draw the surrounding artwork.
- Put the lettering on a perfectly uniform flat {["#ff0000", "#00ff00", "#0000ff"][matte]} background (also inside gaps and enclosed counters), and never use that colour in the lettering. The app removes this background.
- The result fills a {size[0]}x{size[1]} pixel box; keep that aspect ratio."""
    if rotate:
        p += f" The app rotates it {rotate} degrees afterwards; do not rotate it yourself."
    if anchor:
        p += "\n- Image 2 is lettering already drawn for the same group: match its style (tone, texture, edges), but draw the current text."
    return p


#바탕 빼기: 네 모서리 중 바탕색이 가장 센 곳을 바탕으로, 픽셀마다 바탕이 섞인 만큼 투명하게 하고 색을 되돌린다
def remove_matte(im, ch):
    a = np.array(im.convert("RGB")).astype(np.float64)
    others = [i for i in (0, 1, 2) if i != ch]
    corners = [a[0, 0], a[0, -1], a[-1, 0], a[-1, -1]]
    matte = max(corners, key=lambda p: p[ch] - max(p[others[0]], p[others[1]]))
    strength = matte[ch] - max(matte[others[0]], matte[others[1]])
    if strength < 96:
        raise RuntimeError("Codex lettering: the flat background colour was not found")
    excess = np.maximum(0, a[:, :, ch] - np.maximum(a[:, :, others[0]], a[:, :, others[1]]))
    alpha = np.maximum(0, 1 - excess / strength)
    alpha[alpha < 0.12] = 0
    rgb = np.clip(np.round((a - matte * (1 - alpha[:, :, None])) / np.maximum(alpha, 1e-6)[:, :, None]), 0, 255)
    rgb[alpha == 0] = 0
    out = np.dstack([rgb, np.round(alpha * 255)]).astype(np.uint8)
    if not (out[:, :, 3] == 0).any() or not (out[:, :, 3] > 127).any():
        raise RuntimeError("Codex lettering: no transparent background or no lettering in the result")
    return Image.fromarray(out, "RGBA")


#효과음 하나를 그린다. page = 원본 쪽(PIL), c = 상자(pos·translated·word·color·stroke·dir·rotate), anchor = 같은 묶음에서 먼저 그린 글자(PIL RGBA, 없으면 None)
#돌려주는 것: (투명 PNG 그림, 그림을 놓을 자리 [x1, y1, x2, y2])
def letter_box(page, c, anchor=None):
    PW, PH = page.size
    x1, y1, x2, y2 = [int(round(v)) for v in c["pos"]]
    x1, y1, x2, y2 = max(0, x1), max(0, y1), min(PW, x2), min(PH, y2)
    w, h = x2 - x1, y2 - y1
    ref = page.convert("RGB").crop((x1, y1, x2, y2))
    direction = "vertical" if c.get("dir") == "v" or (c.get("dir") != "h" and h > w) else "horizontal"
    label = (f"{c.get('id')}; original source crop {w}x{h}; {direction}; sourceText={json.dumps(c.get('word') or '', ensure_ascii=False)}; native page={PW}x{PH}; "
             f"page-pixel crop={json.dumps({'x': x1, 'y': y1, 'w': w, 'h': h})}; input-image boundaries (not necessarily physical page edges)="
             f"{json.dumps({'left': x1 == 0, 'top': y1 == 0, 'right': x2 == PW, 'bottom': y2 == PH})}")
    ch = matte_channel(c.get("color"), c.get("stroke"))
    place = [x1, y1, x2, y2]
    if max(w, h) > 3 * min(w, h):   # 3:1 보다 길면 바탕색으로 캔버스를 넓혀 가운데에 둔다
        cw, chh = max(w, math.ceil(h / 3)), max(h, math.ceil(w / 3))
        left, top = (cw - w) // 2, (chh - h) // 2
        canvas = Image.new("RGB", (cw, chh), tuple(255 if i == ch else 0 for i in range(3)))
        canvas.paste(ref, (left, top))
        label += f"; Foreground-only canvas planned before generation: {cw}x{chh}; original lettering area x={left}, y={top}, width={w}, height={h}. Added flat matte is empty alpha space, not source artwork. Preserve the original lettering positions within this canvas."
        ref, w, h, place = canvas, cw, chh, [x1 - left, y1 - top, x1 - left + cw, y1 - top + chh]
    prompt = letter_prompt(c["translated"], (w, h), label, ch, c.get("rotate") or 0, anchor is not None)
    images = [ref] + ([anchor] if anchor is not None else [])
    return remove_matte(generate(prompt, images, image_size(w, h)), ch), place


def png_b64(im):
    b = io.BytesIO()
    im.save(b, "PNG")
    return base64.b64encode(b.getvalue()).decode()
