import os, json, re, time, zipfile, subprocess, threading, atexit, shutil, tempfile, webbrowser
import requests
from google import genai
from google.genai import types, errors

#{source}/{target} 자리에 설정에서 고른 언어가 들어간다
PROMPT = """You are a professional manga translator.

  Translation requirements:
  - Translate every input segment from {source} into natural {target}.
  - Preserve meaning, character voice, emotional tone, relationship nuance, emphasis, and sound effects.
  - Localize idioms and sound effects naturally while keeping wording concise enough for speech bubbles.
  - Use surrounding segments only for disambiguation and continuity; never merge or split segments.
  - Write every translated `text` value only in {target}; do not include source text, notes, explanations, or alternatives.
  - Never preserve or repeat original-language text; translate names, terms, and sound effects using natural {target}
  conventions.
  - Translate only the {source} parts. Leave words in other languages or scripts (e.g. "TikTok", brand names, usernames)
  exactly as written.

  Output requirements:
  - Each input segment has a numeric `id`.
  - Return only a JSON object whose `translations` array contains one object with `id` and translated `text` for every input
  segment.
  - Copy every input ID exactly once; order does not matter.
  - Never merge, split, omit, duplicate, or add segments."""


#응답 형태를 고정
SCHEMA = {
    "type": "OBJECT",
    "properties": {
        "translations": {
            "type": "ARRAY",
            "items": {
                "type": "OBJECT",
                "properties": {"id": {"type": "INTEGER"}, "text": {"type": "STRING"}},
                "required": ["id", "text"],
            },
        }
    },
    "required": ["translations"],
}


#JSON 객체가 여러 개 붙어 와도 전부 읽어서 합친다
def parse_translations(text):
    dec = json.JSONDecoder()
    out = {}
    i = 0
    while True:
        while i < len(text) and text[i].isspace():
            i += 1
        if i >= len(text):
            return out
        obj, i = dec.raw_decode(text, i)
        for r in obj.get("translations", []):
            out[r["id"]] = r["text"]


#clients.models.generate_content(model="", contents=,config)
#사용자 키(설정 창) 우선, 없으면 .env 의 GEMINI_API_KEY. 키마다 클라이언트를 하나씩 만들어 재사용
_clients = {}
def get_client(api_key=None):
    key = (api_key or os.environ.get("GEMINI_API_KEY") or "").strip()
    if not key:
        raise ValueError("Gemini API key is required. Enter it in Settings -> API key.")
    if key not in _clients:
        _clients[key] = genai.Client(api_key=key, http_options=types.HttpOptions(
            retry_options=types.HttpRetryOptions(attempts=5,http_status_codes=[408,500,502,503,504])
        ))
    return _clients[key]


#Gemini 가 내용 정책으로 거절함 (빈 답이 온다)
class Blocked(Exception):
    code = 422


#Claude (anthropic SDK). 거절은 정상 응답에 stop_reason="refusal" 로 온다
def ask_claude(model, system, payload, api_key=None, effort="medium"):
    import anthropic
    key = (api_key or os.environ.get("ANTHROPIC_API_KEY") or "").strip()
    if not key:
        raise ValueError("Claude API key is required. Enter it in Settings -> API key.")
    if ("claude", key) not in _clients:
        _clients[("claude", key)] = anthropic.Anthropic(api_key=key, max_retries=5)
    client = _clients[("claude", key)]
    n = len(payload.get("segments", []))
    start = time.time()
    try:
        with client.messages.stream(model=model, max_tokens=64000, system=system, output_config={"effort": effort},
                                    messages=[{"role": "user", "content": json.dumps(payload, ensure_ascii=False)}]) as s:
            r = s.get_final_message()
    except anthropic.APIStatusError as e:
        print(f"{model} 에러 {e.status_code}", flush=True)
        raise errors.APIError(e.status_code, {"error": {"message": f"Claude: {e.message}"[:300]}})
    except anthropic.APIConnectionError as e:
        raise errors.APIError(502, {"error": {"message": f"Claude: cannot connect ({e})"}})
    if r.stop_reason == "refusal":
        reason = getattr(r.stop_details, "category", None)
        print(f"{model} 거절됨 {reason} ({n}줄)", flush=True)
        raise Blocked(f"Claude refused this text ({reason})")
    out = parse_loose("".join(b.text for b in r.content if b.type == "text"))
    print(f"{model} {len(out)}/{n}줄 {time.time() - start:.1f}s (effort {effort})", flush=True)
    return out


#구독 방식 (12-01): 이 컴퓨터에 깔린 공식 프로그램(Claude Code, Codex)에 한 번 묻고 답만 받는다. 지시문·보내는 글·답 형식은 API 로 보낼 때와 같다.
#로그인은 그 프로그램이 갖고 있고 앱은 토큰을 읽지 않는다. 도구·대화 기록을 끄고 빈 폴더에서 돌린다
class CliError(Exception):
    code = 400


CLI_NAME = {"claude": "Claude Code", "codex": "Codex"}
CLI_KEYS = {"claude": ("ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN"), "codex": ("OPENAI_API_KEY", "CODEX_API_KEY")}   # 환경변수에 키가 있으면 구독이 아니라 API 요금으로 나가므로 뺀다
NO_WINDOW = getattr(subprocess, "CREATE_NO_WINDOW", 0)


def cli_exe(name):
    exe = shutil.which(name)
    if not exe:
        raise CliError(f"{CLI_NAME[name]} is not installed. Install it, then log in from Settings → Models.")
    return exe


def cli_env(name):
    return {k: v for k, v in os.environ.items() if k not in CLI_KEYS[name]}


def cli_work():
    work = os.path.join(tempfile.gettempdir(), "fastmanga_agent")
    os.makedirs(work, exist_ok=True)
    return work


def cli_run(name, args, **kw):
    return subprocess.run([cli_exe(name), *args], capture_output=True, text=True, encoding="utf-8", errors="replace", env=cli_env(name), cwd=cli_work(),
                          creationflags=NO_WINDOW, **kw)


#설정 창에 보여 줄 상태: 깔려 있는지, 로그인돼 있는지, 요금제
def claude_cli_status():
    try:
        d = json.loads(cli_run("claude", ["auth", "status", "--json"], timeout=20).stdout)
        return {"installed": True, "logged_in": bool(d.get("loggedIn")), "plan": d.get("subscriptionType"), "models": []}
    except CliError:
        return {"installed": False, "logged_in": False, "plan": None, "models": []}
    except Exception:
        return {"installed": True, "logged_in": False, "plan": None, "models": []}


#Claude Code 가 낸 결과(result 줄)에서 답 글만 꺼낸다. 거절·오류는 예외로
def claude_result(d, model, n=0):
    if d.get("stop_reason") == "refusal":
        print(f"{model} (Claude Code) 거절됨 ({n}줄)", flush=True)
        raise Blocked("Claude refused this text")
    if d.get("is_error") or d.get("subtype") != "success":
        if not claude_cli_status()["logged_in"]:
            raise CliError("Claude Code is not logged in. Log in from Settings → Models.")
        code = d.get("api_error_status")
        print(f"{model} (Claude Code) 에러 {code}", flush=True)
        raise errors.APIError(code if isinstance(code, int) and 400 <= code < 600 else 502, {"error": {"message": f"Claude Code: {str(d.get('result') or d.get('subtype'))[:300]}"}})
    return d.get("result") or ""


CLAUDE_ARGS = ["--tools", "", "--setting-sources", "", "--no-session-persistence"]      # 도구 없음, 사용자 설정 안 읽음, 대화 기록 안 남김
def ask_claude_cli(model, system, payload, effort="medium"):
    n = len(payload.get("segments", []))
    start = time.time()
    try:
        r = cli_run("claude", ["-p", "--model", model, "--effort", effort, "--system-prompt", system, *CLAUDE_ARGS, "--output-format", "json"],
                    input=json.dumps(payload, ensure_ascii=False), timeout=900)
        d = json.loads(r.stdout)
    except subprocess.TimeoutExpired:
        raise errors.APIError(504, {"error": {"message": "Claude Code: no answer in 15 minutes"}})
    except ValueError:
        d = {"is_error": True, "result": (r.stderr or r.stdout).strip() or "no output"}
    out = parse_loose(claude_result(d, model, n))
    print(f"{model} (Claude Code) {len(out)}/{n}줄 {time.time() - start:.1f}s (effort {effort})", flush=True)
    return out


#Codex (ChatGPT 구독). 지시문을 따로 넣는 자리가 없어서 지시문과 보낼 글을 한 글로 보내고, 답 모양은 --output-schema 로 고정한다
CODEX_SCHEMA = {"type": "object", "additionalProperties": False, "required": ["translations"], "properties": {"translations": {"type": "array", "items": {
    "type": "object", "additionalProperties": False, "required": ["id", "text"], "properties": {"id": {"type": "integer"}, "text": {"type": "string"}}}}}}
_codex_models = {"at": 0.0, "list": []}


#공식 Codex App Server 를 띄우고 인사(initialize)까지 보낸다. 답 id 0 이 오면 initialized 를 보내야 한다
def codex_server():
    p = subprocess.Popen([cli_exe("codex"), "app-server"], stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True, encoding="utf-8",
                         errors="replace", env=cli_env("codex"), cwd=cli_work(), creationflags=NO_WINDOW)
    stop = lambda: subprocess.run(["taskkill", "/PID", str(p.pid), "/T", "/F"], capture_output=True, creationflags=NO_WINDOW) if os.name == "nt" else p.kill()

    def send(m):
        p.stdin.write(json.dumps(m) + "\n")
        p.stdin.flush()
    send({"method": "initialize", "id": 0, "params": {"clientInfo": {"name": "fastmanga", "title": "FastManga", "version": "1"}}})
    return p, send, stop


#이 ChatGPT 계정으로 쓸 수 있는 모델 (공식 Codex App Server 의 model/list). 5분 동안 기억한다
def codex_models():
    if _codex_models["list"] and time.time() - _codex_models["at"] < 300:
        return _codex_models["list"]
    out = []
    p, send, stop = codex_server()
    timer = threading.Timer(25, stop)
    timer.start()
    try:
        for line in p.stdout:
            try:
                m = json.loads(line)
            except ValueError:
                continue
            if m.get("id") == 0:
                send({"method": "initialized", "params": {}})
                send({"method": "model/list", "id": 1, "params": {}})
            elif m.get("id") == 1:
                out = [{"id": x.get("id") or x.get("model"), "name": x.get("displayName") or x.get("id"), "default": bool(x.get("isDefault"))}
                       for x in (m.get("result") or {}).get("data", [])]
                break
    except Exception:
        pass
    finally:
        timer.cancel()
        stop()
    if out:
        _codex_models.update(at=time.time(), list=out)
    return out


def codex_cli_status():
    try:
        r = cli_run("codex", ["login", "status"], timeout=20)
    except CliError:
        return {"installed": False, "logged_in": False, "plan": None, "models": []}
    except Exception:
        return {"installed": True, "logged_in": False, "plan": None, "models": []}
    text = (r.stdout + r.stderr).strip()
    ok = r.returncode == 0 and "logged in" in text.lower()
    return {"installed": True, "logged_in": ok, "plan": text.split("using")[-1].strip() if ok and "using" in text else None, "models": codex_models() if ok else []}


#로그인 · 로그아웃 (12-03, 설정 창의 버튼): 그 프로그램이 브라우저를 열어 로그인한다. 끝날 때까지(최대 10분) 기다린 뒤 상태를 돌려준다
#Claude Code = `claude auth login` (구독). Codex = App Server 의 account/login/start 로 받은 OpenAI 로그인 주소를 브라우저로 열고 account/login/completed 를 기다린다
LOGIN_WAIT = 600
_logins = {}   # 이름 → 진행 중인 로그인을 멈추는 함수 (Cancel)


def cli_login(name):
    if name == "claude":
        p = subprocess.Popen([cli_exe("claude"), "auth", "login"], stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                             env=cli_env("claude"), cwd=cli_work(), creationflags=NO_WINDOW)
        _logins[name] = p.kill
        try:
            p.wait(LOGIN_WAIT)
        except subprocess.TimeoutExpired:
            p.kill()
        finally:
            _logins.pop(name, None)
        return claude_cli_status()
    p, send, stop = codex_server()
    _logins[name] = stop
    timer = threading.Timer(LOGIN_WAIT, stop)
    timer.start()
    login, fail = None, None
    try:
        for line in p.stdout:
            try:
                m = json.loads(line)
            except ValueError:
                continue
            if m.get("id") == 0:
                send({"method": "initialized", "params": {}})
                send({"method": "account/login/start", "id": 1, "params": {"type": "chatgpt", "useHostedLoginSuccessPage": True, "appBrand": "codex"}})
            elif m.get("id") == 1:
                r = m.get("result") or {}
                login, url = r.get("loginId"), str(r.get("authUrl") or "")
                if not login or not url.startswith("https://auth.openai.com/"):   # OpenAI 로그인 주소만 연다
                    fail = "no login address from Codex"
                    break
                webbrowser.open(url)
            elif m.get("method") == "account/login/completed" and (m.get("params") or {}).get("loginId") == login:
                if not m["params"].get("success"):
                    fail = m["params"].get("error") or "login failed"
                break
    finally:
        timer.cancel()
        stop()
        _logins.pop(name, None)
    _codex_models["list"] = []
    if fail:
        raise CliError(f"Codex: {fail}")
    return codex_cli_status()


def cli_login_cancel(name):
    if name in _logins:
        _logins[name]()


def cli_logout(name):
    cli_run(name, ["auth", "logout"] if name == "claude" else ["logout"], timeout=30)
    _codex_models["list"] = []
    return claude_cli_status() if name == "claude" else codex_cli_status()


#Codex 에 한 번 묻고 마지막 답 글을 받는다. schema = 답 모양
def codex_run(prompt, schema, model, effort):
    tag = f"{time.time_ns()}_{threading.get_ident()}"
    schema_file, answer = os.path.join(cli_work(), f"codex_schema_{tag}.json"), os.path.join(cli_work(), f"codex_answer_{tag}.txt")
    with open(schema_file, "w", encoding="utf-8") as f:
        json.dump(schema, f)
    #맨 끝의 "-" = 글은 표준 입력으로
    args = ["exec", "--skip-git-repo-check", "--ephemeral", "-s", "read-only", "-C", cli_work(), "-c", f"model_reasoning_effort={effort}", "--output-schema", schema_file, "-o", answer, *(["-m", model] if model else []), "-"]
    try:
        r = cli_run("codex", args, input=prompt, timeout=900)
    except subprocess.TimeoutExpired:
        raise errors.APIError(504, {"error": {"message": "Codex: no answer in 15 minutes"}})
    finally:
        try:
            os.remove(schema_file)
        except OSError:
            pass
    try:
        with open(answer, encoding="utf-8") as f:
            text = f.read()
        os.remove(answer)
    except OSError:
        text = ""
    if r.returncode != 0 or not text.strip():
        if not codex_cli_status()["logged_in"]:
            raise CliError("Codex is not logged in. Log in from Settings → Models.")
        code, msg = 502, (r.stderr.strip().splitlines() or ["no output"])[-1]
        for line in r.stderr.splitlines():   # 마지막 "ERROR: {...}" 줄에 이유가 있다
            if line.startswith("ERROR:"):
                try:
                    e = json.loads(line[6:])
                    code, msg = e.get("status") or code, (e.get("error") or {}).get("message") or line[6:]
                except ValueError:
                    msg = line[6:].strip()
        print(f"{model} (Codex) 에러 {code}", flush=True)
        raise errors.APIError(code if isinstance(code, int) and 400 <= code < 600 else 502, {"error": {"message": f"Codex: {str(msg)[:300]}"}})
    return text


def codex_default(model):   # 비어 있으면 이 계정의 기본 모델 (Codex 설정 파일의 모델은 계정에서 안 받을 수 있다)
    return model or next((m["id"] for m in codex_models() if m["default"]), None)


def ask_codex(model, system, payload, effort="medium"):
    n = len(payload.get("segments", []))
    start = time.time()
    model = codex_default(model)
    prompt = system + "\n\nThis is a pure text task: do not run commands or read files, answer directly.\n\nInput:\n" + json.dumps(payload, ensure_ascii=False)
    out = parse_loose(codex_run(prompt, CODEX_SCHEMA, model, effort))
    print(f"{model} (Codex) {len(out)}/{n}줄 {time.time() - start:.1f}s (effort {effort})", flush=True)
    return out


MODEL = os.environ.get("TRANSLATE_MODEL", "gemini-3.6-flash")          # 프런트가 모델을 안 보냈을 때만 쓰는 기본값
FALLBACK_MODELS = ["gemini-3.5-flash", "gemini-3.5-flash-lite"]        # 503(과부하)·429(일일 한도)면 순서대로 대체

#429 응답에서 기다릴 시간(초). 하루 한도(PerDay)면 None
QUOTA_ID = re.compile(r"'quotaId':\s*'([^']+)'")
RETRY_DELAY = re.compile(r"'retryDelay':\s*'(\d+(?:\.\d+)?)s'")
def retry_delay(text):
    if "PerDay" in text:
        return None
    m = RETRY_DELAY.search(text)
    return min(float(m.group(1)), 90) + 1 if m else 20.0


#JSON 이 깨져 오면 (작은 모델) {"id": N, "text": "..."} 조각만 골라 읽는다
PAIR = re.compile(r'\{\s*"id"\s*:\s*(\d+)\s*,\s*"text"\s*:\s*("(?:[^"\\]|\\.)*")')
def parse_loose(text):
    try:
        return parse_translations(text[text.find("{"):text.rfind("}") + 1])
    except ValueError:
        return {int(i): json.loads(t) for i, t in PAIR.findall(text)}


#SCHEMA 를 JSON Schema 표기로 (llama-server 가 이 형태로만 출력하게 강제)
JSON_SCHEMA = {"type": "object", "required": ["translations"], "properties": {"translations": {"type": "array", "items": {
    "type": "object", "required": ["id", "text"], "properties": {"id": {"type": "integer"}, "text": {"type": "string"}}}}}}


def ask(base_url, model, system, payload, api_key=None, local=False, thinking = None, model2=None): #req 보내고 응답받기


    start=time.time()
    if not base_url:     #when gen api
        client = get_client(api_key)
        #model2(설정의 Model 2)가 오면 model → model2. 매 요청마다 model 부터 다시 시도한다
        candidates = [model] + ([model2] if model2 and model2 != model else []) if model2 else [model] + [m for m in FALLBACK_MODELS if m != model]
        last = None
        n = len(payload.get("segments", []))
        queue, waits, daily = list(candidates), {}, False
        while queue:
            m = queue.pop(0)
            try:

                resp = client.models.generate_content(
                    model=m,
                    contents=json.dumps(payload, ensure_ascii=False),
                    config=types.GenerateContentConfig(
                        system_instruction=system,
                        response_mime_type="application/json",
                        response_schema=SCHEMA,
                        thinking_config=types.ThinkingConfig(thinking_level=thinking) if thinking else None,
                    ),
                )
                if resp.text is None:
                    reason = getattr(resp.prompt_feedback, "block_reason", None) or (resp.candidates[0].finish_reason if resp.candidates else None)
                    print(f"{m} 거절됨 {reason} ({n}줄)", flush=True)
                    raise Blocked(f"Gemini refused this text ({reason})")
                out = parse_loose(resp.text)
                print(f"{m} model 로 대체 되었습니다. " if m!=model else f"{m} 정상 작동", f"{len(out)}/{n}줄 {time.time() - start:.1f}s", flush=True)
                return out

            except errors.APIError as e:
                last = e
                text = str(e)
                print(f"{m} model 에러 발생 {e.code} {QUOTA_ID.findall(text) or e.message[:120]}", flush=True)
                if e.code == 429:
                    #분당 한도면 API 가 알려준 시간만큼 기다렸다가 같은 모델로 다시 (3번까지). 하루 한도면 다음 모델로
                    d = retry_delay(text)
                    if d is None:
                        daily = True
                    elif waits.get(m, 0) < 3:
                        waits[m] = waits.get(m, 0) + 1
                        print(f"{m} {d:.0f}초 뒤 다시", flush=True)
                        time.sleep(d)
                        queue.insert(0, m)
                    continue
                if e.code == 400 and thinking and "thinking" in str(
                    e.message).lower():  # 이 모델이 그 생각 수준을 안 받음 → 기본값으로 다시
                    thinking = None
                    continue
                if e.code < 500:  # 그 외 4xx는 우리 요청 문제 → 그대로 에러
                    raise


        if isinstance(last, errors.APIError) and last.code == 429:
            kind = "daily quota" if daily else "per-minute rate limit"
            raise errors.APIError(429, {
                "error": {"message": f"{kind} exceeded for {', '.join(candidates)}", "status": "RESOURCE_EXHAUSTED"}})
        raise last

    else:   #others
        try:
            r = requests.post(
                base_url.rstrip("/") + "/chat/completions",
                headers={"Authorization": f"Bearer {api_key}"} if api_key else {},
                json={**({"model": model} if model else {}),
                      **({"response_format": {"type": "json_schema", "json_schema": {"name": "translations",
                                                                                     "schema": JSON_SCHEMA}}} if local else {}),
                      "messages": [{"role": "system", "content": system},
                                   {"role": "user", "content": json.dumps(payload, ensure_ascii=False)}]},
                timeout=880 if local else 170,
            )
        except requests.RequestException as e:
            raise errors.APIError(502, {"error": {"message": f"cannot reach {base_url}: {e}"}})
        if not r.ok:
            raise errors.APIError(r.status_code, {"error": {"message": r.text[:300]}})
        text = r.json()["choices"][0]["message"]["content"] or ""
        print(f"[translate] {model} {len(payload['segments'])}문장 {time.time() - start:.1f}s ({base_url})", flush=True)
        return parse_loose(text)


LLAMA_ZIP_URL = "https://github.com/ggml-org/llama.cpp/releases/download/b11195/llama-b11195-bin-win-vulkan-x64.zip"
LLAMA_DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "llama")
GGUF_DIR = os.path.join(os.environ.get("HF_HOME") or os.path.join(os.path.expanduser("~"), ".cache", "huggingface"), "gguf")
LLAMA_PORT = 8790
LLAMA_CONTEXT = 16384   # 요청 하나에 들어갈 토큰 수 (문장 + 번역문). -np 1 이라 요청은 줄 서서 하나씩

LOCAL_MODELS = {
    "qwen3.5-9b": ("unsloth/Qwen3.5-9B-GGUF", "Qwen3.5-9B-Q4_K_M.gguf"),
    "qwen3.5-9b-uncensored": ("HauhauCS/Qwen3.5-9B-Uncensored-HauhauCS-Aggressive", "Qwen3.5-9B-Uncensored-HauhauCS-Aggressive-Q4_K_M.gguf"),
    "qwen3.6-27b-uncensored": ("HauhauCS/Qwen3.6-27B-Uncensored-HauhauCS-Aggressive", "Qwen3.6-27B-Uncensored-HauhauCS-Aggressive-IQ4_XS.gguf"),
    "qwen3.6-35b-a3b-uncensored": ("HauhauCS/Qwen3.6-35B-A3B-Uncensored-HauhauCS-Aggressive", "Qwen3.6-35B-A3B-Uncensored-HauhauCS-Aggressive-Q4_K_P.gguf"),
    "vntl-llama3-8b": ("lmg-anon/vntl-llama3-8b-v2-gguf", "vntl-llama3-8b-v2-hf-q5_k_m.gguf"),
    "gemma4-e2b-it": ("unsloth/gemma-4-E2B-it-qat-GGUF", "gemma-4-E2B-it-qat-UD-Q4_K_XL.gguf"),
    "gemma4-e4b-it": ("unsloth/gemma-4-E4B-it-qat-GGUF", "gemma-4-E4B-it-qat-UD-Q4_K_XL.gguf"),
    "gemma4-12b-it": ("unsloth/gemma-4-12B-it-qat-GGUF", "gemma-4-12B-it-qat-UD-Q4_K_XL.gguf"),
    "gemma4-26b-a4b-it": ("unsloth/gemma-4-26B-A4B-it-qat-GGUF", "gemma-4-26B-A4B-it-qat-UD-Q4_K_XL.gguf"),
    "gemma4-31b-it": ("unsloth/gemma-4-31B-it-qat-GGUF", "gemma-4-31B-it-qat-UD-Q4_K_XL.gguf"),
}

def kill_port(port):
    out = subprocess.run(["netstat", "-ano"], capture_output=True).stdout.decode("ascii", "ignore")
    for line in out.splitlines():
        if f":{port} " in line and "LISTENING" in line:
            pid = line.split()[-1]
            if pid.isdigit() and int(pid) != os.getpid():
                subprocess.run(["taskkill", "/PID", pid, "/F"], capture_output=True)


local_status = {"state": "idle", "text": "", "done": 0, "total": 0}   # idle / downloading / starting / ready / error. 프런트가 진행 표시에 씀
_llama_proc = None
_llama_model = None
_llama_lock = threading.Lock()


def download(url, path, label, status=None):
    status = local_status if status is None else status
    if os.path.exists(path):
        return
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with requests.get(url, stream=True, timeout=30) as r:
        r.raise_for_status()
        status.update(state="downloading", text=label, done=0, total=int(r.headers.get("content-length", 0)))
        with open(path + ".part", "wb") as f:
            for chunk in r.iter_content(1 << 20):
                f.write(chunk)
                status["done"] += len(chunk)
    os.replace(path + ".part", path)


#ggml-cpu-*.dll 은 CPU 종류별이라 전부 둔다 (실행할 때 이 PC CPU 에 맞는 것 하나를 고름)
LLAMA_KEEP = re.compile(r"^(llama-server\.exe|llama-server-impl\.dll|llama-common\.dll|llama\.dll|mtmd\.dll|ggml.*\.dll|libomp\.dll|LICENSE.*)$")

def llama_exe():
    exe = os.path.join(LLAMA_DIR, "llama-server.exe")
    if not os.path.exists(exe):
        z = os.path.join(LLAMA_DIR, "llama.zip")
        download(LLAMA_ZIP_URL, z, "llama.cpp")
        with zipfile.ZipFile(z) as zf:
            zf.extractall(LLAMA_DIR, [n for n in zf.namelist() if LLAMA_KEEP.match(os.path.basename(n))])
        os.remove(z)
    return exe


def local_stop():
    global _llama_proc, _llama_model
    if _llama_proc and _llama_proc.poll() is None:
        _llama_proc.terminate()
        _llama_proc.wait(10)
    _llama_proc = _llama_model = None
    kill_port(LLAMA_PORT)

atexit.register(local_stop)


def local_running(model_id):
    return _llama_model == model_id and _llama_proc is not None and _llama_proc.poll() is None


def local_ensure(model_id):
    global _llama_proc, _llama_model
    with _llama_lock:
        if local_running(model_id):
            return f"http://127.0.0.1:{LLAMA_PORT}/v1"
        try:
            repo, file = LOCAL_MODELS[model_id]
            exe = llama_exe()
            path = os.path.join(GGUF_DIR, file)
            download(f"https://huggingface.co/{repo}/resolve/main/{file}", path, file)
            local_stop()   # 이전 서버(고아 포함) 정리
            local_status.update(state="starting", text=model_id, done=0, total=0)
            log = open(os.path.join(LLAMA_DIR, "server.log"), "w", encoding="utf-8")
            _llama_proc = subprocess.Popen([exe, "-m", path, "--host", "127.0.0.1", "--port", str(LLAMA_PORT), "-c", str(LLAMA_CONTEXT), "-np", "1",
                                            "--reasoning-budget", "0"], stdout=log, stderr=subprocess.STDOUT, creationflags=subprocess.CREATE_NO_WINDOW)
            t = time.time()
            while True:
                if _llama_proc.poll() is not None:
                    raise RuntimeError("llama-server stopped (see llama/server.log)")
                try:
                    if requests.get(f"http://127.0.0.1:{LLAMA_PORT}/health", timeout=2).ok:
                        break
                except requests.RequestException:
                    pass
                if time.time() - t > 300:
                    raise RuntimeError("llama-server did not start in 5 minutes")
                time.sleep(0.5)
            _llama_model = model_id
            local_status.update(state="ready", text=model_id)
            return f"http://127.0.0.1:{LLAMA_PORT}/v1"
        except Exception as e:
            local_status.update(state="error", text=str(e))
            raise


#프런트가 번역 전에 부른다: 바로 돌아가고, 받기·띄우기는 뒤에서. 진행은 local_status 로
def local_prepare(model_id):
    if model_id not in LOCAL_MODELS:
        raise ValueError(f"unknown local model: {model_id}")
    if local_running(model_id):
        local_status.update(state="ready", text=model_id)
        return
    local_status.update(state="starting", text=model_id, done=0, total=0)
    threading.Thread(target=lambda: local_ensure(model_id), daemon=True).start()


def req(lines, source="Japanese", target="Korean", model=None, api_key=None, base_url=None, local=False, model2=None, provider=None, effort="medium"):
    payload = {
        "source_language": source,
        "target_language": target,
        "context": [],
        "segments": [{"id": t["id"], "text": t["word"]} for t in lines],
    }
    system = PROMPT.format(source=source, target=target)
    if local:  # local
        return ask(local_ensure(model), model, system, payload, local=True)
    if provider == "claude":
        return ask_split(lambda p: ask_claude(model, system, p, api_key, effort), payload)
    if provider == "claude_cli":   #Claude 구독: 키 없이 Claude Code 로
        return ask_split(lambda p: ask_claude_cli(model, system, p, effort), payload)
    if provider == "codex":        #ChatGPT 구독: 키 없이 Codex 로
        return ask_split(lambda p: ask_codex(model, system, p, effort), payload)
    if base_url:       #open ai gpt 등 OpenAI 호환
        return ask(base_url, model, system, payload, api_key=api_key)
    #제미나이
    return ask_split(lambda p: ask(None, model or MODEL, system, p, api_key=api_key, model2=model2), payload)


#거절된 묶음만 반씩 나눠 다시 보낸다 (3 번까지). 끝까지 거절되는 줄은 원문 그대로
MAX_SPLIT = 3
def ask_split(fn, payload, depth=0):
    try:
        return fn(payload)
    except Blocked:
        segs = payload["segments"]
        if len(segs) < 2 or depth >= MAX_SPLIT:
            print(f"[translate] 거절된 {len(segs)}줄은 원문 그대로 둠", flush=True)
            return {}
        half = len(segs) // 2
        out = {}
        for part in (segs[:half], segs[half:]):
            out.update(ask_split(fn, {**payload, "segments": part}, depth + 1))
        return out


def req_and_fill_res(lines, source="Japanese", target="Korean", model=None, **kw):
    out = req(lines, source, target, model, **kw)
    missing = [t for t in lines if not out.get(t["id"],"").strip()]
    for t in missing:
        out[t["id"]] = t["word"]
    return out


