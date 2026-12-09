from fastapi import FastAPI, UploadFile, Form, Response, Header, HTTPException, Request
from fastapi.responses import StreamingResponse
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from PIL import Image
import io, os, json, asyncio
from concurrent.futures import ThreadPoolExecutor
from Process import setup
from Process.translate import req_and_fill_res, local_prepare, local_status, claude_cli_status, codex_cli_status, cli_login, cli_login_cancel, cli_logout, CliError
from fonts.fonts import list_fonts, font_sets, FONTS_DIR
from google.genai import errors as genai_errors
ROOT = os.path.dirname(os.path.abspath(__file__))

app = FastAPI()
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"], expose_headers=["X-Text-Boxes"])


#처음 PROCESS 할 때 탐지 모델을 메모리에 올린다 (AI 패키지·모델 파일은 앱을 켤 때 launch.py 가 받는다). 그 전엔 탐지·OCR·지우기 라우트가 409 를 돌려준다
@app.post("/setup/prepare")
def setup_prepare():
    setup.prepare()
    return setup.status


@app.get("/setup/status")
def setup_status():
    return setup.status


#자동 업데이트 (Process/update.py)
@app.get("/update/check")
def update_check():
    from Process import update
    return update.check()


@app.post("/update/install")
def update_install():
    from Process import update
    return update.install()


@app.get("/update/status")
def update_status():
    from Process import update
    return update.status


def models():
    if not setup.ready():
        raise HTTPException(409, "AI models are not installed yet")
    from Process import detect_ocr, inpaint
    return detect_ocr, inpaint


#인페인팅 결과는 PNG 바이트 그대로 보낸다 (base64 JSON 보다 1/3 작고, 프런트가 디코드할 필요 없음)
def png_response(out):
    buf = io.BytesIO()
    out.save(buf, format="PNG", compress_level=1)   # 압축 낮게 = 빠르게. 브라우저로 가는 임시 결과라 용량보다 속도
    return Response(buf.getvalue(), media_type="image/png")


#설정 창의 Thresholds (12-09): 화면이 탐지·읽기 요청마다 "대사,효과음" 문턱값을 보낸다. 그 뒤의 지우기·CHAT 도 같은 값을 쓴다 (detect_ocr.TH)
def use_th(th):
    mod = models()[0]
    if th:
        text, sfx = (min(0.95, max(mod.LOW, float(v))) for v in th.split(","))
        mod.TH.update(text=text, onomatopoeia=sfx)
    return mod


@app.post("/detect")
async def detect(file: UploadFile, classes: str = Form("text"), th: str = Form("")):
    wanted = tuple(c.strip() for c in classes.split(",") if c.strip()) or ("text",)
    return use_th(th).detect_boxes(Image.open(io.BytesIO(await file.read())), wanted)


@app.post("/ocr")
async def ocr_route(file: UploadFile, contents: str = Form(...), ocr: str = Form("hayai"), th: str = Form("")):
    return use_th(th).ocr_boxes(Image.open(io.BytesIO(await file.read())), json.loads(contents), ocr)


@app.post("/paddle_ocr/prepare")
def paddle_ocr_prepare():
    d = models()[0]
    d.paddle_prepare()
    return d.paddle_status


@app.get("/paddle_ocr/status")
def paddle_ocr_status():
    return models()[0].paddle_status


@app.post("/translate")
def translate(body: dict, api_key: str | None = Header(default=None, alias="X-Api-Key")):
    local =body.get("local",False)
    base_url = body.get("base_url")
    if base_url !=None and base_url.strip()=="":
        raise HTTPException(400, "enter the Base URL in Settings")

    if local:
        try:
            return req_and_fill_res(body["lines"], body.get("source", None), body.get("target", "English"),
                                    body.get("model"), local=local)
        except Exception as e:
            c = getattr(e, "code", None)
            raise HTTPException(c if 400 <= (c or 0) <600 else 502, str(e))

    elif body.get("provider") in ("claude", "claude_cli", "codex"):   #claude = API 키, claude_cli·codex = 구독 (이 컴퓨터의 Claude Code·Codex)
        try:
            return req_and_fill_res(body["lines"], body.get("source", None), body.get("target", "English"),
                                    body.get("model"), api_key=api_key, provider=body["provider"], effort=body.get("effort", "medium"))
        except Exception as e:
            c = getattr(e, "code", None)
            raise HTTPException(c if 400 <= (c or 0) < 600 else 502, str(e))

    elif base_url:
        try:
            return req_and_fill_res(body["lines"], body.get("source", None), body.get("target", "English"),
                                    body.get("model"), base_url=base_url, api_key=api_key)
        except Exception as e:
            c = getattr(e, "code", None)
            raise HTTPException(c if 400 <= (c or 0) < 600 else 502, str(e))

    else:
        try:
            return req_and_fill_res(body["lines"], body.get("source", None), body.get("target", "English"),
                                    body.get("model"), base_url=base_url, api_key=api_key, model2=body.get("model2"))

        except genai_errors.APIError as e:  # 키가 틀리거나(400/403) 한도(429) 등 API 쪽 오류 -> 그 코드와 메시지를 그대로
            raise HTTPException(e.code ,f" Gemini: {e.message}")

        except Exception as e:
            c=getattr(e,"code",None)
            raise HTTPException(c if 400 <= (c or 0) < 600 else 502, str(e))


#Claude 구독: 이 컴퓨터에 Claude Code 가 깔려 있고 로그인돼 있는지 (설정 창이 보여 준다)
@app.get("/claude_cli/status")
def claude_cli_status_route():
    return claude_cli_status()


#Codex: 깔려 있는지·로그인돼 있는지와 이 계정으로 쓸 수 있는 모델 목록
@app.get("/codex_cli/status")
def codex_cli_status_route():
    return codex_cli_status()


#Claude Code · Codex 로그인 · 로그아웃 (12-03, 설정 창의 버튼). 로그인은 브라우저에서 끝날 때까지 기다렸다가 상태를 돌려준다
@app.post("/cli/{name}/{action}")
def cli_account_route(name: str, action: str):
    if name not in ("claude", "codex") or action not in ("login", "logout", "cancel"):
        raise HTTPException(404, "unknown")
    try:
        return cli_login(name) if action == "login" else cli_logout(name) if action == "logout" else cli_login_cancel(name)
    except CliError as e:
        raise HTTPException(400, str(e))


#채팅 (Process/agents_chat.py, 12-01): 화면의 CHAT 칸 → Claude Code. 답은 한 줄에 JSON 하나씩 흘려보낸다
@app.post("/chat")
def chat_route(body: dict, request: Request):
    from Process import agents_chat
    return StreamingResponse(agents_chat.run(body, f"http://127.0.0.1:{request.scope['server'][1]}"), media_type="application/x-ndjson", headers={"Cache-Control": "no-cache"})


@app.post("/chat/stop")
def chat_stop(body: dict):
    from Process import agents_chat
    agents_chat.stop(str(body.get("id")))
    return {"ok": True}


#Claude Code 가 띄운 도구 프로그램(Process/agents_mcp.py)이 부른다: 도구 목록, 도구 하나 돌리기
@app.post("/chat/tools")
def chat_tools():
    from Process import agents_chat
    return agents_chat.TOOLS


@app.post("/chat/tool")
def chat_tool(body: dict):
    from Process import agents_chat
    return agents_chat.call(body["project"], body["tool"], body.get("args"))


@app.post("/local_llm/prepare")
def local_llm_prepare(body: dict):
    try:
        local_prepare(body["model"])
    except ValueError as e:
        raise HTTPException(400, str(e))
    return local_status


@app.get("/local_llm/status")
def local_llm_status():
    return local_status


#검열 붓으로 가린 자리 (12-03): 화면이 보낸 PNG(검은 칸 = 가림) → 쪽 크기 bool. 없으면 None
async def censor_mask(censor):
    if censor is None:
        return None
    import numpy as np
    a = np.array(Image.open(io.BytesIO(await censor.read())).convert("RGBA"))[:, :, 3] > 0
    return a if a.any() else None


@app.post("/inpaint_lama")
async def inpaint_lama_route(file: UploadFile, contents: str = Form(...), model: str = Form("lama"), tile: int = Form(0), original: UploadFile = None):   # model: lama 또는 flux (설정의 Inpainting model). tile: 조각의 최대 한 변 (0 = 모델 기본값. 고급 지우기는 상자를 안 쪼개려고 크게 준다)
    image, boxes = Image.open(io.BytesIO(await file.read())), json.loads(contents)
    first = Image.open(io.BytesIO(await original.read())) if original is not None else image   # 원본 쪽 그림: 마스크 없는 상자의 글자 마스크를 여기서 잰다 (12-09). file 이 이미 지운 그림일 때만 따로 온다
    return png_response(models()[1].inpaint_lama(image, boxes, tile=tile or None, model=model, original=first))


#Codex 로 효과음 바꾸기 (Process/codex_image.py replace_box, 12-02 사용자가 정한 합치는 방식): 원본 쪽 + 상자들 → 상자마다 탐지 상자(pos)만 잘라
#글자 마스크 칠한 그림·번역문과 함께 보내 "원문을 지우고 번역문을 원문 스타일로 써라" 한 번에. 받은 그림을 상자 크기로 맞춘다
#돌려주는 것: 쪽마다 {상자 id: {png: 상자 그림 base64, text: 쓴 번역문, box: 놓을 자리} 또는 {error}} 의 목록 (보낸 쪽 순서). 화면이 이 그림을 그 자리에 얹는다 (sfx.ts)
#한 요청에 여러 쪽 (12-03): file · contents 를 쪽 수만큼 같은 순서로 보낸다. 검열 붓 자리(censor)는 있는 쪽만, 파일 이름 = 쪽 순번 (예: "2.png")
#  화면(브라우저)은 같은 서버에 요청을 동시에 6개까지만 보내서, 쪽마다 요청 하나면 32자리를 다 못 쓴다 → PROCESS 는 쪽들을 6묶음 이하로 묶어 보낸다
#(나눠서 그리던 letter_box 는 혹시 몰라 codex_image.py 에 남겨 뒀다)
#상자들은 동시에 보낸다 (12-02): 앱 전체에서 한 번에 최대 32개 (CODEX_POOL). 여러 쪽의 요청이 함께 와도 32개를 넘지 않는다
CODEX_POOL = ThreadPoolExecutor(32)


@app.post("/codex_letter")
async def codex_letter_route(request: Request):
    from Process import codex_image, inpaint
    form = await request.form()
    opts = json.loads(form.get("codex") or "{}")   # codex = {host, effort, image, quality, note} (12-03, codex_image.py opts)
    censors = {int(f.filename.split(".")[0]): f for f in form.getlist("censor")}
    jobs = []   # (쪽 순번, 쪽 그림, 가린 자리, 상자)
    for k, (file, contents) in enumerate(zip(form.getlist("file"), form.getlist("contents"))):
        page = Image.open(io.BytesIO(await file.read())).convert("RGB")
        hide = await censor_mask(censors.get(k))
        jobs += [(k, page, hide, c) for c in json.loads(contents)]

    def one(job):
        _, page, hide, c = job
        crop, m, hidden, box = inpaint.codex_crop(page, c, hide)   # 탐지 상자 그대로만 보낸다. 돌린 상자(pos_rot)는 똑바로 펴서 (12-03)
        im = codex_image.replace_box(crop, c["translated"], m, c.get("word") or "", hidden, opts)
        return {"png": codex_image.png_b64(im), "text": c["translated"], "box": box}
    loop = asyncio.get_running_loop()
    got = await asyncio.gather(*[loop.run_in_executor(CODEX_POOL, one, j) for j in jobs], return_exceptions=True)
    out = [{} for _ in form.getlist("file")]
    for (k, _, _, c), g in zip(jobs, got):
        if isinstance(g, BaseException):
            print(f"[codex_letter] 상자 {c['id']} 실패: {str(g)[:300]}", flush=True)
        out[k][c["id"]] = {"error": codex_image.why(g)} if isinstance(g, BaseException) else g
    return out


#Send GPT (12-04): 쪽 그림을 통째로 Codex 그림 모델에 보내 번역된 그림을 받는다 (codex_image.translate_page). 요청 하나에 여러 쪽 (file 을 쪽 수만큼, censor 파일 이름 = 쪽 순번)
#쪽들은 효과음 Codex 와 같은 자리(CODEX_POOL, 동시 32개)에서 돈다. 돌려주는 것: 쪽마다 {png} 또는 {error} (보낸 순서)
@app.post("/codex_page")
async def codex_page_route(request: Request):
    from Process import codex_image
    form = await request.form()
    opts = json.loads(form.get("codex") or "{}")
    lang = form.get("target") or "Korean"
    censors = {int(f.filename.split(".")[0]): f for f in form.getlist("censor")}
    jobs = [(Image.open(io.BytesIO(await f.read())).convert("RGB"), await censor_mask(censors.get(k))) for k, f in enumerate(form.getlist("file"))]
    loop = asyncio.get_running_loop()
    got = await asyncio.gather(*[loop.run_in_executor(CODEX_POOL, lambda j=j: codex_image.png_b64(codex_image.translate_page(j[0], lang, j[1], opts))) for j in jobs], return_exceptions=True)
    for g in got:
        if isinstance(g, BaseException):
            print(f"[codex_page] 실패: {str(g)[:300]}", flush=True)
    return [{"error": codex_image.why(g, "")} if isinstance(g, BaseException) else {"png": g} for g in got]


#FLUX.3 Klein (Process/flux.py): 처음 고를 때 실행 프로그램과 모델을 받는다
@app.post("/flux/prepare")
def flux_prepare():
    from Process import flux
    return flux.prepare()


@app.get("/flux/status")
def flux_status():
    from Process import flux
    return flux.status


#원상복구: 상자들이 지운 자리만 원본(file) 픽셀로 되돌린 erased 를 준다
@app.post("/restore")
async def restore_route(file: UploadFile, erased: UploadFile, contents: str = Form(...)):
    return png_response(models()[1].restore(Image.open(io.BytesIO(await file.read())), Image.open(io.BytesIO(await erased.read())), json.loads(contents)))


#효과음 상자마다 원본에서 잰 값 (글자색·회전·늘이기·글자 크기). 화면이 이 값으로 효과음을 그린다 (11-28)
@app.post("/sfx_measure")
def sfx_measure_route(file: UploadFile, erased: UploadFile, contents: str = Form(...)):
    models()
    from Process.sfx_style import measure_page
    return measure_page(Image.open(file.file), Image.open(erased.file), json.loads(contents))


#데스크톱 앱 내보내기: 프런트가 캔버스로 그린 PNG 를 폴더 경로와 함께 보내면 그 폴더에 쓴다.
@app.post("/export")
async def export_file(file: UploadFile, folder: str = Form(...), name: str = Form(...)):
    folder = os.path.abspath(folder)
    if not os.path.isdir(folder):
        raise HTTPException(400, "folder not found")
    if "/" in name or "\\" in name or ".." in name:
        raise HTTPException(400, "bad file name")
    with open(os.path.join(folder, name), "wb") as f:
        f.write(await file.read())
    return {"ok": True}


@app.post("/api_key")
def save_api_key(api_key:str=Form(...)):
    with open(os.path.join(ROOT, ".env"), "w", encoding="utf-8") as f:
        f.write(f"GEMINI_API_KEY={api_key}\n")
    os.environ["GEMINI_API_KEY"] = api_key


#설정 창의 값(제공자·모델·언어·폰트·API 키)을 앱 폴더의 settings.json 에 둔다. 화면 저장소(localStorage)는 앱 주소(포트)가 바뀌면 안 보여서 (11-23)
SETTINGS = os.path.join(ROOT, "settings.json")
@app.post("/settings")
def save_settings(data:dict):
    with open(SETTINGS, "w", encoding="utf-8")as f:
        json.dump(data,f,ensure_ascii=False,indent=1)
    return {"ok":True}


@app.get("/settings")
def load_settings():
    if not os.path.exists(SETTINGS):
        return {}
    else:
        with open(SETTINGS,"r",encoding="utf-8")as f:
            return json.load(f)


if os.path.isdir(FONTS_DIR):
    app.mount("/fontfiles", StaticFiles(directory=FONTS_DIR), name="fontfiles")

@app.get("/fonts")
def fonts():
    return list_fonts() if os.path.isdir(FONTS_DIR) else []


#번역 언어별 폰트 묶음 (fonts/sets.json): 설정 창이 번역 언어에 맞는 폰트만 보여 주고, 효과음 Auto 가 그 언어의 폰트를 고른다
@app.get("/fontsets")
def fontsets():
    return font_sets()


#프로젝트 저장 (코하루식 디스크 저장): /projects/... — projects.py
from projects import router as projects_router
app.include_router(projects_router)


FRONTEND_DIST = os.path.join(ROOT, "frontend", "dist")
if os.path.isdir(FRONTEND_DIST):
    app.mount("/", StaticFiles(directory=FRONTEND_DIST, html=True), name="frontend")
