#채팅 (12-01): 화면의 CHAT 칸에서 보낸 글을 Claude Code 에 넘기고, Claude Code 가 agents_tool.py 의 함수를 도구로 불러 프로젝트를 고친다
#  run()   = 글 하나를 보내고, Claude Code 가 내는 것(글·도구 호출·끝)을 한 줄에 JSON 하나씩 화면으로 흘려보낸다
#  call()  = Claude Code 가 도구를 부르면 agents_mcp.py 가 백엔드(/chat/tool)를 거쳐 여기로 온다
#좌표: 모델이 보고 말하는 좌표는 view_page 가 주는 "쪽 전체 그림"의 픽셀이다 (긴 변 1568, 2배까지 키움). 원본 좌표와 바꾸는 일은 여기서 한다
import os, sys, io, json, base64, subprocess, uuid
from PIL import Image, ImageDraw
from Process import agents_tool as T
from Process.translate import cli_exe, cli_env, cli_work, CliError, NO_WINDOW

VIEW_SIDE = 1568      # agents_tool.view_page 가 맞추는 긴 변과 같아야 한다
SERVER = "fastmanga"
MODELS = ("sonnet", "haiku", "opus", "fable")
WRITES = ("add_boxes", "read_boxes", "set_translations", "set_words", "erase", "delete_boxes", "link_boxes", "rotate_boxes", "reset_page", "paint_mask", "erase_mask", "clear_mask")   # 프로젝트를 고치는 도구: 끝나면 화면이 그 쪽을 다시 불러온다
ERASES = ("erase", "delete_boxes", "reset_page")                                                   # 지운 그림까지 바뀌는 도구

PAGE = {"type": "integer", "description": "Page number, starting at 1"}
BOX = {"type": "array", "items": {"type": "number"}, "minItems": 4, "maxItems": 4}
IDS = {"type": "array", "items": {"type": "integer"}}


def _tool(name, description, props, required=("page",)):
    return {"name": name, "description": description, "inputSchema": {"type": "object", "properties": props, "required": list(required), "additionalProperties": False}}


TOOLS = [
    _tool("list_pages", "List the pages of the project: page number, how many text boxes it has, and whether its lettering has been erased.", {}, ()),
    _tool("get_page", "Get the text boxes of one page: id, pos [x0, y0, x1, y1], word (source text read by OCR), translated, sfx, "
          "mask ('auto' = made by OCR, 'painted' = painted with paint_mask, 'none' = no mask yet), for linked boxes group (group number) and order (reading order in the group), "
          "and for rotated boxes rotate (degrees clockwise; pos is the box before rotation, turned around its centre).", {"page": PAGE}),
    _tool("view_page", "Look at a page. kind 'original' = the scan, 'erased' = the page after its lettering was erased, 'mask' = the scan with the boxes' text masks painted magenta. "
          "boxes=true draws the existing text boxes and their ids on the picture. crop=[x0, y0, x1, y1] (full-page pixels) zooms into a region.",
          {"page": PAGE, "kind": {"type": "string", "enum": ["original", "erased", "mask"]}, "boxes": {"type": "boolean"}, "crop": BOX}),
    _tool("add_boxes", "Add text boxes for lettering that has no box yet. Each box is [x0, y0, x1, y1] in full-page pixels, tight around one lettering group. "
          "Returns the new ids. The new boxes have no mask and are not read yet: call read_boxes for them (it reads the text and makes their masks).", {"page": PAGE, "boxes": {"type": "array", "items": BOX}}, ("page", "boxes")),
    _tool("read_boxes", "Run OCR on boxes (fills word) and make their text masks. A mask painted with paint_mask is kept. A box that comes back with mask \"none\" got no mask (no lettering shape was found in it): only that box needs paint_mask. Without ids it reads every box that has not been read yet.", {"page": PAGE, "ids": IDS}),
    _tool("set_translations", "Write translations into boxes. New translations are not drawn until the user presses Render or PROCESS. For linked boxes, give the whole word's translation to the first box of the group (order 1): it is split over the group's boxes.",
          {"page": PAGE, "translations": {"type": "array", "items": {"type": "object", "properties": {"id": {"type": "integer"}, "text": {"type": "string"}}, "required": ["id", "text"]}}}, ("page", "translations")),
    _tool("set_words", "Correct the source text of boxes when OCR misread it. Write what the lettering in the picture really says. Translation, position and mask stay as they are.",
          {"page": PAGE, "words": {"type": "array", "items": {"type": "object", "properties": {"id": {"type": "integer"}, "text": {"type": "string"}}, "required": ["id", "text"]}}}, ("page", "words")),
    _tool("erase", "Erase the original lettering of boxes from the page picture. Without ids it erases every read box. A box without a mask is erased as a whole box. "
          "model 'lama' = fast. 'flux' = slow, cleaner over artwork. Which one to try first is in your instructions.",
          {"page": PAGE, "ids": IDS, "model": {"type": "string", "enum": ["lama", "flux"]}}),
    _tool("delete_boxes", "Remove boxes. The area they erased goes back to the original picture.", {"page": PAGE, "ids": IDS}, ("page", "ids")),
    _tool("link_boxes", "Link boxes that hold one word split apart (for example by a character drawn in between) so they are read and translated as one word. "
          "ids = 2 or more box ids in reading order. Their source text, translation and mask are cleared: call read_boxes for them next.", {"page": PAGE, "ids": IDS}, ("page", "ids")),
    _tool("rotate_boxes", "Move, resize or rotate text boxes so each fits its lettering tightly. For each box give angle in degrees "
          "(clockwise, 0 = upright, the slant of the lettering) and optionally pos [x0, y0, x1, y1] = the new box before rotation (full-page pixels; to move or resize it), turned around its centre. "
          "Reading, erasing and drawing then use only the inside of the rotated box. Source text, translation and mask are kept.",
          {"page": PAGE, "boxes": {"type": "array", "items": {"type": "object", "properties": {"id": {"type": "integer"}, "angle": {"type": "number"}, "pos": BOX}, "required": ["id", "angle"]}}}, ("page", "boxes")),
    _tool("paint_mask", "Paint the text mask of a box (the pixels that will be erased) with a round brush. lines = brush strokes, each a list of [x, y] points joined in order (one point = a dot). "
          "width = brush thickness in pixels. Run the strokes along the lettering with a width a little thicker than its strokes, so the brush covers the letters fully, outline included. "
          "lines and width are in full-page pixels; or, if you picked them on a crop view, give that same crop and use pixels of the crop picture. Returns the mask size and how many pixels were added.",
          {"page": PAGE, "id": {"type": "integer"}, "lines": {"type": "array", "items": {"type": "array", "items": {"type": "array", "items": {"type": "number"}, "minItems": 2, "maxItems": 2}, "minItems": 1}, "minItems": 1},
           "width": {"type": "number", "exclusiveMinimum": 0}, "crop": BOX}, ("page", "id", "lines", "width")),
    _tool("erase_mask", "Rub out part of a box's mask with the same brush as paint_mask (same lines, width and crop). Use it where the mask spilled onto the artwork.",
          {"page": PAGE, "id": {"type": "integer"}, "lines": {"type": "array", "items": {"type": "array", "items": {"type": "array", "items": {"type": "number"}, "minItems": 2, "maxItems": 2}, "minItems": 1}, "minItems": 1},
           "width": {"type": "number", "exclusiveMinimum": 0}, "crop": BOX}, ("page", "id", "lines", "width")),
    _tool("clear_mask", "Remove the whole mask of a box, to paint it again from nothing.", {"page": PAGE, "id": {"type": "integer"}}, ("page", "id")),
    _tool("reset_page", "Reset a page to the original image: removes all its text boxes and its erased picture (the reset button of the tool bar). Only when the user asks for it.",
          {"page": PAGE}, ("page",)),
]

SYSTEM = """You are the assistant inside FastManga, a manga translation app. The user is working on one project and talks to you in the app's CHAT panel.
You act only through the fastmanga tools. Pages are numbered from 1. The project is translated from {source} into {target}.

A page has text boxes: id, pos [x0, y0, x1, y1], word (source text read by OCR), translated, sfx, mask ('auto' = made by OCR, 'painted' = painted by you, or 'none').
Coordinates: every position you receive or give is in pixels of the full-page picture that view_page returns. Never take box positions from a cropped view.
Only paint_mask and erase_mask accept points picked on a crop: give them that same crop, and the lines and width in pixels of the crop picture.

What the user usually asks:
- Check translations: get_page, compare word with translated (view_page when the picture matters), fix with set_translations.
  word comes from OCR and can be wrong. If a word looks misread (garbled, or it does not fit the scene), view that box on the original with crop,
  write what it really says with set_words, and fix its translation too.
- Check erasing: view_page with kind "erased", the full page. Do not be strict. A box is fine unless leftover lettering is plainly visible at normal size
  (dark strokes, readable letters, an obvious smudge). Faint ghosts, slight tone differences and soft blur are fine: leave them and do not zoom in to hunt for them.
  Only for a box that is plainly bad: erase it with model {erase_first}. If it is still plainly bad after that, try {erase_rest}, one try each, in that order.
  Then stop and say what is left. If the box itself is in the wrong place (it does not cover the lettering), delete_boxes, add a better box, read_boxes and erase it once.
- Find missed lettering. Always these steps, in this order, none skipped:
  1. view_page with kind "original" and boxes=true. For dialogue, narration or sound-effect lettering that no box covers, call add_boxes.
  2. Check the new boxes in one look: view_page kind "original" with boxes=true and crop around them.
     If a box does not tightly cover its lettering (cut off, too big, off place, or the lettering is slanted), fix it with rotate_boxes
     (pos = the corrected box, angle = the slant of the lettering). Check once more only if you changed something.
  3. read_boxes with the ids of those boxes. It reads the text and makes each box's mask itself. Never touch the mask of a box that got one
     (no paint_mask, erase_mask or clear_mask on it, and no need to look at it).
  4. Only for a box that read_boxes returns with mask "none": paint its mask yourself with paint_mask and check it once (see "Painting a mask").
  5. set_translations for the new boxes. Do not erase them: the user erases with Erase or PROCESS.
- Agent detect (a message starting with "Agent detect"): the pictures of those boxes are attached; read the lettering from them yourself
  (only if a picture is missing: view_page kind "original" with crop = that box's pos). Write exactly what it says with set_words and its translation with set_translations.
  The mask: the app has already made the mask of each box where it could, and the message says which boxes have none. Never touch the mask of a box that has one
  (no paint_mask, erase_mask or clear_mask on it, and no need to look at it). Only for a box the message says has no mask: paint all of its mask yourself with paint_mask
  (crop = the crop written for its picture, lines and width in pixels of that picture) and check it once (see "Painting a mask").
  If a box has no lettering, say so and leave it. Do not add, delete, OCR (read_boxes) or erase boxes.
- Painting a mask: paint_mask is a brush. It marks the pixels of a box's lettering that will be erased. Look at a crop of the box first and give that crop to paint_mask.
  Draw strokes that follow the lettering: for each letter, lines through the middle of its strokes, with width a little thicker than the strokes of the lettering
  (for a small or thin word one line through the whole word is enough). Every letter of the box must end up fully under the brush, outline included.
  A little background around the letters is fine; whole letters left uncovered are not.
  Check with view_page kind "mask" (magenta = mask) and crop around the box, box by box: count the letters of the word and see that each one is covered.
  A letter or part still showing: paint_mask more strokes over it. Mask far over the artwork or another box's lettering: erase_mask over that part, or clear_mask and paint again.
  Only paint masks when a task above says so or the user asks.
- Text boxes can be rotated to fit the lettering: for slanted lettering, rotate_boxes its box to the slant of the lettering so it fits tightly
  (angle = the slant, pos = a tight box before rotation). When you add a box for slanted lettering, rotate it right after add_boxes.
- You do not draw (render) lettering. The user draws it with Render or PROCESS.
- Link split lettering: when one word is split over separate boxes, link_boxes with their ids in reading order, then read_boxes for those ids,
  then set_translations with the whole word's translation on the first box (order 1).
"All pages" means: list_pages, then work page by page.

Do only what was asked. Do not touch boxes that are fine. Never erase, delete or add boxes unless the user asked for it or the task above says so.
If a tool fails, say so and stop; do not try other tools to get around it.
Write nothing before or between tool calls: no plans, no notes. When the work is done, reply once, in the user's language, in one or two short sentences saying what you changed (page and box ids)."""

CTX = {}     # 프로젝트 → 그 대화에서 쓸 값 (글자 읽는 모델)
PROCS = {}   # 대화 id → 돌고 있는 Claude Code


def _scale(project, page):
    d = T.project_dir(project)
    file = T._file(T.load_meta(d), page)
    W, H = Image.open(os.path.join(d, "pages", file)).size
    return min(2, VIEW_SIDE / max(W, H)), W, H


#crop (쪽 전체 그림의 픽셀) → 원본에서 자를 자리. 쪽 밖은 잘라 낸다
def _area(crop, s, W, H):
    x0, y0, x1, y1 = (v / s for v in crop)
    area = [max(0, int(min(x0, x1))), max(0, int(min(y0, y1))), min(W, int(max(x0, x1)) + 1), min(H, int(max(y0, y1)) + 1)]
    if area[2] - area[0] < 4 or area[3] - area[1] < 4:
        raise ValueError(f"crop {list(crop)} is outside the page picture ({round(W * s)}x{round(H * s)})")
    return area


def _text(v):
    return [{"type": "text", "text": v if isinstance(v, str) else json.dumps(v, ensure_ascii=False)}]


def _ids(args):
    return [int(i) for i in args["ids"]] if args.get("ids") else None


#쪽 그림. boxes 면 이미 있는 상자의 테두리와 번호를 그 위에 그린다 (어디에 상자가 없는지 모델이 눈으로 보게)
def _jpeg(img):
    buf = io.BytesIO()
    img.save(buf, format="JPEG", quality=90)
    return buf.getvalue()


def _view(project, page, args):
    s, W, H = _scale(project, page)
    kind, crop = args.get("kind") or "original", args.get("crop")
    area = _area(crop, s, W, H) if crop else None
    data = T.view_page(project, page, "original" if kind == "mask" else kind, area)
    img = Image.open(io.BytesIO(data))
    if kind == "mask":   #상자들의 글자 마스크를 마젠타로 칠해 보여 준다 (12-03)
        import numpy as np
        full = np.zeros((H, W), bool)
        meta = T.load_meta(T.project_dir(project))
        for c in meta.get("contents", {}).get(T._file(meta, page), []):
            if c.get("mask") and c.get("mask_area"):
                x0, y0, x1, y1 = (int(v) for v in c["mask_area"])
                m = np.array(Image.open(io.BytesIO(base64.b64decode(c["mask"]))).convert("L")) > 127
                full[y0:y0 + m.shape[0], x0:x0 + m.shape[1]] |= m[:H - y0, :W - x0]
        if area:
            full = full[area[1]:area[3], area[0]:area[2]]
        a = np.array(img.convert("RGB"))
        a[np.array(Image.fromarray(full).resize(img.size, Image.NEAREST))] = (255, 0, 255)
        img = Image.fromarray(a)
    if args.get("boxes") or kind == "mask":
        ox, oy = (area[0], area[1]) if area else (0, 0)
        z = img.width / ((area[2] - area[0]) if area else W)   # 원본 픽셀 → 이 그림의 픽셀
        draw = ImageDraw.Draw(img)
        for c in (T.get_page(project, page) if args.get("boxes") else []):
            a, b, c2, e = ((c["pos"][0] - ox) * z, (c["pos"][1] - oy) * z, (c["pos"][2] - ox) * z, (c["pos"][3] - oy) * z)
            if c.get("rotate"):   # 돌린 상자 (12-03): 돌린 모양 그대로. 번호는 그 모서리에
                from Process import rotbox
                pts = [((x - ox) * z, (y - oy) * z) for x, y in rotbox.corners(c["pos"], c["rotate"])]
                draw.polygon(pts, outline=(255, 0, 200), width=3)
                a, b = min(pts, key=lambda p: p[0] + p[1])
            else:
                draw.rectangle([a, b, c2, e], outline=(255, 0, 200), width=3)
            label = str(c["id"])
            tw = draw.textlength(label, font_size=22) + 8
            draw.rectangle([a, max(0, b - 26), a + tw, max(0, b - 26) + 26], fill=(255, 0, 200))
            draw.text((a + 4, max(0, b - 26) + 1), label, fill=(255, 255, 255), font_size=22)
        data = _jpeg(img)
    if area:
        note = f"Page {page} ({kind}), zoomed crop of {[round(v) for v in crop]}. This crop is {img.width}x{img.height} px: do not take box positions from it. For paint_mask and erase_mask you may give lines and width in pixels of this picture together with crop={[round(v) for v in crop]}."
    else:
        note = f"Page {page} ({kind}), full page, {img.width}x{img.height} px. Box positions in every tool are pixels of this picture."
    if args.get("boxes"):
        note += " Pink rectangles with numbers are the existing text boxes and their ids."
    if kind == "mask":
        note += " Magenta pixels are the text masks of the boxes (what will be erased)."
    return [{"type": "image", "data": base64.b64encode(data).decode(), "mimeType": "image/jpeg"}, *_text(note)]


def _call(project, tool, args):
    if tool == "list_pages":
        return _text(T.list_pages(project))
    page = int(args["page"])
    if tool == "view_page":
        return _view(project, page, args)
    s, W, H = _scale(project, page)
    if tool in ("paint_mask", "erase_mask"):
        crop = args.get("crop")
        if crop:   # 잘라 본 그림에서 그은 선: 그 그림의 픽셀 → 원본 (view_page 가 그 조각을 키운 배율로 나눈다)
            area = _area(crop, s, W, H)
            z, ox, oy = min(2, VIEW_SIDE / max(area[2] - area[0], area[3] - area[1])), area[0], area[1]
        else:
            z, ox, oy = s, 0, 0
        real = [[[ox + p[0] / z, oy + p[1] / z] for p in line] for line in args["lines"]]
        return _text(getattr(T, tool)(project, page, int(args["id"]), real, args["width"] / z))
    if tool == "clear_mask":
        return _text(T.clear_mask(project, page, int(args["id"])))
    if tool == "get_page":
        return _text([{**c, "pos": [round(v * s) for v in c["pos"]]} for c in T.get_page(project, page)])
    if tool == "add_boxes":
        added = T.add_boxes(project, page, [[v / s for v in b] for b in args["boxes"]])
        return _text({"added": [{"id": a["id"], "pos": [round(v * s) for v in a["pos"]]} for a in added]})
    if tool == "read_boxes":
        return _text({"read": T.read_boxes(project, page, _ids(args), CTX.get(project, {}).get("ocr") or "hayai")})
    if tool == "set_translations":
        return _text({"changed": T.set_translations(project, page, {int(t["id"]): str(t["text"]) for t in args["translations"]})})
    if tool == "set_words":
        return _text({"changed": T.set_words(project, page, {int(t["id"]): str(t["text"]) for t in args["words"]})})
    if tool == "erase":
        return _text({"erased": T.erase(project, page, _ids(args), args.get("model") or "lama")})
    if tool == "delete_boxes":
        return _text({"deleted": T.delete_boxes(project, page, _ids(args) or [])})
    if tool == "link_boxes":
        return _text({"linked": T.link_boxes(project, page, _ids(args) or [])})
    if tool == "rotate_boxes":
        return _text({"rotated": T.rotate_boxes(project, page, [{**b, **({"pos": [v / s for v in b["pos"]]} if b.get("pos") else {})} for b in args["boxes"]])})
    if tool == "reset_page":
        return _text({"removed_boxes": T.reset_page(project, page)})
    raise ValueError(f"unknown tool {tool}")


#도구 하나를 돌린다. 오류는 예외로 올리지 않고 모델이 읽고 고칠 수 있게 글로 돌려준다
def call(project, tool, args):
    try:
        return {"content": _call(project, tool, args or {})}
    except Exception as e:
        print(f"[chat] {tool} {args} 실패: {type(e).__name__}: {e}", flush=True)
        return {"content": _text(f"Error: {getattr(e, 'detail', None) or e}"), "isError": True}


def _kill(proc):
    if proc.poll() is None:
        if os.name == "nt":   # Claude Code 가 띄운 것(agents_mcp.py)까지 같이 끈다
            subprocess.run(["taskkill", "/T", "/F", "/PID", str(proc.pid)], capture_output=True, creationflags=NO_WINDOW)
        else:
            proc.kill()


def stop(chat):
    proc = PROCS.get(chat)
    if proc:
        _kill(proc)


#Codex 로 글 하나를 보낸다 (12-02, codex exec --json). 도구는 Claude Code 와 같은 agents_mcp.py
#  지시문은 developer_instructions 로, 도구 승인은 default_tools_approval_mode="approve" 로 (묻지 않고 부른다). 사용자의 Codex 설정 파일은 안 읽는다(다른 도구 서버가 딸려 오지 않게)
#  내는 줄: thread.started(대화 id) · item.started / item.completed(mcp_tool_call = 도구, agent_message = 글) · turn.completed · turn.failed / error
def _codex(proc_box, chat, body, system, text, mcp, session, effort, line, images=()):
    from Process.translate import codex_default, codex_cli_status
    model = codex_default(body.get("model") if isinstance(body.get("model"), str) else "")
    conf = ["-c", f"model_reasoning_effort={effort}", "-c", f"developer_instructions={json.dumps(system)}",
            "-c", f"mcp_servers.{SERVER}.command={json.dumps(mcp[0])}", "-c", f"mcp_servers.{SERVER}.args={json.dumps(mcp[1:], ensure_ascii=False)}",
            "-c", f"mcp_servers.{SERVER}.required=true", "-c", f'mcp_servers.{SERVER}.default_tools_approval_mode="approve"', "-c", f"mcp_servers.{SERVER}.tool_timeout_sec=1800"]
    args = [*(["exec", "resume", session] if session else ["exec"]), "--json", "--skip-git-repo-check", "--ignore-user-config",
            *([] if session else ["-s", "read-only", "-C", cli_work()]), *conf, *(["-m", model] if model else []), *[a for p in images for a in ("-i", p)], "-"]
    proc = proc_box[0] = PROCS[chat] = subprocess.Popen([cli_exe("codex"), *args], stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, encoding="utf-8", errors="replace",
                                                        env=cli_env("codex"), cwd=cli_work(), creationflags=NO_WINDOW)
    err = []
    import threading
    threading.Thread(target=lambda: err.extend(proc.stderr.readlines()), daemon=True).start()   # 오류 글은 따로 모은다 (안 읽으면 가득 차서 멈춘다)
    proc.stdin.write(text)
    proc.stdin.close()
    last, fail, done = "", None, False
    for raw in proc.stdout:
        try:
            m = json.loads(raw)
        except ValueError:
            continue
        kind, item = m.get("type"), m.get("item") or {}
        if kind == "thread.started":
            session = m.get("thread_id") or session
            yield line({"t": "session", "id": session})
        elif item.get("type") == "mcp_tool_call" and kind == "item.started":
            yield line({"t": "tool", "id": item.get("id"), "name": item.get("tool"), "args": item.get("arguments") or {}})
        elif item.get("type") == "mcp_tool_call" and kind == "item.completed":
            name, res = item.get("tool"), item.get("result") or {}
            ok = item.get("status") == "completed" and not item.get("error") and not res.get("is_error") and not res.get("isError")
            yield line({"t": "tool_done", "id": item.get("id"), "name": name, "page": (item.get("arguments") or {}).get("page"), "ok": ok, "changed": ok and name in WRITES, "picture": ok and name in ERASES})
        elif item.get("type") == "agent_message" and kind == "item.completed":
            last = item.get("text") or last   # 도구를 부르기 전의 말은 버리고 마지막 답만 남긴다
        elif kind == "turn.completed":
            done = True
        elif kind in ("turn.failed", "error"):
            fail = str((m.get("error") or {}).get("message") or m.get("message") or "Codex failed")
    proc.wait()
    if done and not fail:
        if last:
            yield line({"t": "text", "text": last})
        yield line({"t": "done", "error": None, "session": session})
    else:
        if not fail and not codex_cli_status()["logged_in"]:
            fail = "Codex is not logged in. Log in from Settings → Models."
        tail = [x.strip() for x in err if x.strip() and "rmcp::transport" not in x]
        yield line({"t": "done", "error": (fail or (tail[-1] if tail else "Codex stopped without an answer"))[:400], "session": session})


#Agent detect (12-02): 상자 자리를 원본에서 잘라(조금 넓혀) view_page 의 crop 과 같은 크기로 키운 JPEG 들. 돌려주는 것: [(그림 이름, JPEG bytes)]
def _box_pictures(project, page, ids):
    boxes = {c["id"]: c for c in T.get_page(project, page)}
    s, W, H = _scale(project, page)
    out = []
    for i in ids:
        c = boxes.get(int(i))
        if not c:
            continue
        x0, y0, x1, y1 = c["pos"]
        m = 0.08 * max(x1 - x0, y1 - y0)
        crop = [round(v * s) for v in (max(0, x0 - m), max(0, y0 - m), min(W, x1 + m), min(H, y1 + m))]   # paint_mask 에 crop 으로 그대로 주면 같은 자리가 나온다
        out.append((f"box {c['id']} (crop {crop})", T.view_page(project, page, "original", _area(crop, s, W, H))))
    return out


#글 하나를 보낸다. body: id(대화 한 번의 이름) · project · text · with(claudecode · codex) · session(이어 갈 대화) · model · effort · page(보고 있는 쪽) · selected(고른 상자) · source · target · ocr
#base = 이 백엔드의 주소 (agents_mcp.py 가 여기로 도구 호출을 넘긴다). 내는 것: {"t": "session" | "text" | "tool" | "tool_done" | "done", ...} 한 줄씩
def run(body, base):
    line = lambda ev: json.dumps(ev, ensure_ascii=False) + "\n"
    project, chat = body["project"], str(body.get("id") or uuid.uuid4().hex)
    model = body.get("model") if body.get("model") in MODELS else "sonnet"
    effort = body.get("effort") if body.get("effort") in ("low", "medium", "high") else "medium"
    session = body.get("session") or None
    cfg = os.path.join(cli_work(), f"mcp_{uuid.uuid4().hex}.json")
    proc = None
    box = [None]   # Codex 쪽에서 띄운 프로그램 (끝에서 끄려고)
    files, pics = [], []   # Agent detect 의 상자 그림 (Codex 에 줄 임시 파일)
    try:
        CTX[project] = {"ocr": body.get("ocr") or "hayai"}
        pages = T.list_pages(project)
        page = int(body.get("page") or 1)
        note = f"[The user has page {page} of {len(pages)} open."
        if body.get("selected"):
            note += f" Selected box ids on that page: {body['selected']}."
        if 1 <= page <= len(pages):
            s, _, _ = _scale(project, page)
            note += " Boxes on that page: " + json.dumps([{**c, "pos": [round(v * s) for v in c["pos"]]} for c in T.get_page(project, page)], ensure_ascii=False)
        note += "]\n\n"
        if body.get("look") and 1 <= page <= len(pages):
            #Agent detect: 마스크 없는 상자에 앱이 RF-DETR 마스크를 먼저 칠해 둔다 (12-09). 화면에는 도구 하나가 돈 것처럼 알린다 (그 쪽을 다시 불러오게)
            #마스크가 나온 상자는 에이전트가 건드리지 않는다 (사용자 결정: 에이전트의 붓질은 빗나가서 잘 나온 마스크를 망친다). 후보가 없던 상자만 에이전트가 칠한다
            yield line({"t": "tool", "id": "auto_mask", "name": "auto_mask", "args": {"page": page}})
            try:
                made = T.auto_mask(project, page, [int(i) for i in body["look"]])
            except Exception:
                made = None   # 모델을 못 올렸다 등: 마스크 없이 간다 (에이전트가 처음부터 칠한다)
            yield line({"t": "tool_done", "id": "auto_mask", "name": "auto_mask", "page": page, "ok": made is not None, "changed": bool(made), "picture": False})
            pics = _box_pictures(project, page, body["look"])
        if pics:
            note += (f"[Attached pictures, in order: {', '.join(t for t, _ in pics)}. They are from page {page}, cut from the original scan (a little wider than the box). "
                     "Read the lettering from them directly; do not call view_page to read it.]\n\n")
            bare = [c["id"] for c in T.get_page(project, page) if c["id"] in [int(i) for i in body["look"]] and c["mask"] == "none"]
            note += f"[Masks: {'boxes ' + str(bare) + ' have no mask, paint those' if bare else 'every one of those boxes already has its mask'}. Do not change the mask of a box that already has one.]\n\n"
        python = os.path.join(os.path.dirname(sys.executable), "python.exe")   # 앱은 창 없는 pythonw 로 돌 수 있다. 도구 프로그램은 표준 입출력이 있는 python 으로
        mcp = [python if os.path.isfile(python) else sys.executable, os.path.join(os.path.dirname(os.path.abspath(__file__)), "agents_mcp.py"), base, project]
        #다시 지울 때의 모델 순서: lama → flux (12-03 사용자 결정으로 지우기에서 Codex 를 뺌. 전에는 codex → lama → flux)
        order = ["lama", "flux"]
        system = SYSTEM.format(source=body.get("source") or "Japanese", target=body.get("target") or "Korean",
                               erase_first=f'"{order[0]}"', erase_rest=" then ".join(f'"{m}"' for m in order[1:]))
        old = PROCS.get(chat)
        if old:
            _kill(old)
        if body.get("with") == "codex":
            for k, (_, b) in enumerate(pics):   # Codex 는 그림을 파일로 받는다 (-i). 끝나면 finally 에서 지운다
                files.append(os.path.join(cli_work(), f"box_{uuid.uuid4().hex}_{k}.jpg"))
                with open(files[-1], "wb") as f:
                    f.write(b)
            yield from _codex(box, chat, body, system, note + str(body.get("text") or ""), mcp, session, effort, line, files)
            return
        with open(cfg, "w", encoding="utf-8") as f:
            json.dump({"mcpServers": {SERVER: {"command": mcp[0], "args": mcp[1:]}}}, f, ensure_ascii=False)
        args = ["-p", "--model", model, "--effort", effort, "--system-prompt", system,
                "--tools", "", "--setting-sources", "", "--strict-mcp-config", "--mcp-config", cfg, "--allowedTools", ",".join(f"mcp__{SERVER}__{t['name']}" for t in TOOLS),
                "--input-format", "stream-json", "--output-format", "stream-json", "--verbose", *(["--resume", session] if session else [])]
        proc = PROCS[chat] = subprocess.Popen([cli_exe("claude"), *args], stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, encoding="utf-8", errors="replace",
                                              env={**cli_env("claude"), "MCP_TOOL_TIMEOUT": "1800000"}, cwd=cli_work(), creationflags=NO_WINDOW)
        images = [{"type": "image", "source": {"type": "base64", "media_type": "image/jpeg", "data": base64.b64encode(b).decode()}} for _, b in pics]
        proc.stdin.write(json.dumps({"type": "user", "message": {"role": "user", "content": [{"type": "text", "text": note + str(body.get("text") or "")}, *images]}}) + "\n")
        proc.stdin.close()
        calls, tail, result = {}, [], None
        for raw in proc.stdout:
            try:
                m = json.loads(raw)
            except ValueError:
                tail = (tail + [raw.strip()])[-5:]   # JSON 이 아닌 줄(오류 글)은 끝의 몇 줄만 남긴다
                continue
            if not isinstance(m, dict):
                continue
            kind = m.get("type")
            if kind == "system" and m.get("subtype") == "init":
                yield line({"t": "session", "id": m.get("session_id")})
            elif kind == "assistant":
                for b in (m.get("message") or {}).get("content") or []:   # 도구를 부르기 전의 혼잣말(글 블록)은 안 보낸다. 마지막 답만 끝에서 보낸다
                    if b.get("type") == "tool_use":
                        name, inp = str(b.get("name", "")).split("__")[-1], b.get("input") or {}
                        calls[b.get("id")] = (name, inp.get("page"))
                        yield line({"t": "tool", "id": b.get("id"), "name": name, "args": inp})
            elif kind == "user":
                content = (m.get("message") or {}).get("content")
                for b in content if isinstance(content, list) else []:
                    if b.get("type") == "tool_result" and b.get("tool_use_id") in calls:
                        name, pg = calls.pop(b["tool_use_id"])
                        ok = not b.get("is_error")   # 실패한 도구는 아무것도 안 고쳤으니 화면이 다시 불러올 것이 없다
                        yield line({"t": "tool_done", "id": b["tool_use_id"], "name": name, "page": pg, "ok": ok, "changed": ok and name in WRITES, "picture": ok and name in ERASES})
            elif kind == "result":
                result = m
        proc.wait()
        if result is None:
            yield line({"t": "done", "error": (" ".join(tail) or "Claude Code stopped without an answer")[-400:], "session": session})
        elif result.get("is_error") or result.get("subtype") != "success":
            text = str(result.get("result") or result.get("subtype") or "error")
            yield line({"t": "done", "error": text[:400], "session": None if "No conversation found" in text else result.get("session_id") or session})
        else:
            if result.get("result"):
                yield line({"t": "text", "text": str(result["result"])})
            yield line({"t": "done", "error": None, "session": result.get("session_id") or session})
    except CliError as e:
        yield line({"t": "done", "error": str(e), "session": session})
    except Exception as e:
        yield line({"t": "done", "error": f"{getattr(e, 'detail', None) or e}", "session": session})
    finally:   # 화면이 끊거나(멈추기) 끝나면 Claude Code · Codex 를 끈다
        for p in (proc, box[0]):
            if p:
                _kill(p)
                if PROCS.get(chat) is p:
                    PROCS.pop(chat, None)
        for f in (cfg, *files):
            try:
                os.remove(f)
            except OSError:
                pass
