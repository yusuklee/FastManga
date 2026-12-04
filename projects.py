
import json
import os
import re
import shutil
import tempfile
import threading
import time

from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import FileResponse
from starlette.datastructures import UploadFile

IMAGE_EXT = (".png", ".jpg", ".jpeg", ".jfif", ".webp", ".bmp", ".gif", ".avif")


def projects_root():
    root = os.environ.get("MANGA_PROJECTS_DIR") or os.path.join(
        os.environ.get("LOCALAPPDATA") or os.path.expanduser("~"), "FastManga", "projects"
    )
    os.makedirs(root, exist_ok=True)
    return root


def safe_name(name):
    name = re.sub(r'[<>:"/\\|?*\x00-\x1f]', "_", name).strip().rstrip(".")
    return name or "untitled"


def project_dir(name, must_exist=True):
    d = os.path.join(projects_root(), safe_name(name))
    if must_exist and not os.path.isfile(os.path.join(d, "project.json")):
        raise HTTPException(404, f"project not found: {name}")
    return d


def natural_key(s):
    return [int(t) if t.isdigit() else t.lower() for t in re.split(r"(\d+)", s)]


_locks = {}
_locks_guard = threading.Lock()


def project_lock(name):
    """프로젝트 하나의 project.json 읽기-고치기-쓰기를 직렬화하는 잠금"""
    with _locks_guard:
        return _locks.setdefault(safe_name(name), threading.Lock())


def write_json_atomic(path, data):
    fd, tmp = tempfile.mkstemp(prefix=".project-", suffix=".tmp", dir=os.path.dirname(path))   # 고유한 임시 파일명 (동시에 써도 안 섞임)
    with os.fdopen(fd, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False)
    if os.path.isfile(path):
        shutil.copyfile(path, path + ".bak")
    os.replace(tmp, path)


def load_meta(d):
    path = os.path.join(d, "project.json")
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    except (json.JSONDecodeError, UnicodeDecodeError):
        if not os.path.isfile(path + ".bak"):
            raise
        print(f"[projects] {path} is corrupted, using .bak", flush=True)
        with open(path + ".bak", encoding="utf-8") as f:
            return json.load(f)


def save_meta(d, meta):
    meta["updated"] = time.time()
    write_json_atomic(os.path.join(d, "project.json"), meta)


#페이지 파일명: 0001_원래이름.webp 처럼 번호를 붙여 순서를 고정한다
def page_filename(index, original):
    stem, ext = os.path.splitext(os.path.basename(original))
    return f"{index + 1:04d}_{safe_name(stem)}{ext.lower() or '.png'}"


def detail(meta):
    """프런트가 쓰는 형태. 파일 URL 은 /projects/<이름>/file/... 로"""
    name = meta["name"]
    base = f"/projects/{name}"
    return {
        "name": name,
        "created": meta.get("created"),
        "updated": meta.get("updated"),
        "pages": [
            {"file": p["file"], "name": p["name"], "url": f"{base}/file/pages/{p['file']}"} for p in meta["pages"]
        ],
        "contents": meta.get("contents", {}),
        "erased": {f: f"{base}/file/erased/{f}.png" for f in meta.get("erased", [])},
        "censor": {f: f"{base}/file/censor/{f}.png" for f in meta.get("censor", [])},   # 검열 붓으로 가린 자리 (12-03)
        "gpt": {f: f"{base}/file/gpt/{f}.png" for f in meta.get("gpt", [])},   # Send GPT 로 받은 번역된 쪽 그림 (12-04)
    }


router = APIRouter(prefix="/projects")


SAMPLE_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "sample")   # 앱에 들어 있는 샘플 만화


def ensure_sample():
    """처음 한 번만 샘플 만화로 "Sample" 프로젝트를 만든다. 표시 파일(.sample_added)이 있으면 다시 안 만든다 → 지우면 안 돌아온다"""
    marker = os.path.join(projects_root(), ".sample_added")
    if os.path.exists(marker) or not os.path.isdir(SAMPLE_DIR):
        return
    files = sorted((f for f in os.listdir(SAMPLE_DIR) if f.lower().endswith(IMAGE_EXT)), key=natural_key)
    if files and not os.path.exists(project_dir("Sample", must_exist=False)):
        _create("Sample", [(f, os.path.join(SAMPLE_DIR, f)) for f in files])
    open(marker, "w").close()


@router.get("")
def list_projects():
    try:
        ensure_sample()
    except Exception as e:
        print(f"[projects] sample project not created: {e}", flush=True)
    out = []
    for d in sorted(os.listdir(projects_root())):
        path = os.path.join(projects_root(), d, "project.json")
        if not os.path.isfile(path):
            continue
        try:
            meta = load_meta(os.path.join(projects_root(), d))
        except Exception:
            continue
        out.append({
            "name": meta["name"],
            "pages": len(meta["pages"]),
            "created": meta.get("created"),
            "updated": meta.get("updated"),
            "done": len(meta.get("erased", [])),
            "thumb": f"/projects/{meta['name']}/file/pages/{meta['pages'][0]['file']}" if meta["pages"] else None,
        })
    return sorted(out, key=lambda p: -(p.get("updated") or 0))


def _create(name, sources):
    """sources: [(원래 파일명, bytes 또는 경로)]"""
    name = safe_name(name)
    d = project_dir(name, must_exist=False)
    if os.path.exists(d):
        raise HTTPException(409, f"project already exists: {name}")
    os.makedirs(os.path.join(d, "pages"))
    os.makedirs(os.path.join(d, "erased"))
    pages = []
    for i, (orig, src) in enumerate(sources):
        fname = page_filename(i, orig)
        dst = os.path.join(d, "pages", fname)
        if isinstance(src, (bytes, bytearray)):
            with open(dst, "wb") as f:
                f.write(src)
        else:
            shutil.copy2(src, dst)
        pages.append({"file": fname, "name": os.path.basename(orig)})
    meta = {"name": name, "created": time.time(), "pages": pages, "contents": {}, "erased": []}
    save_meta(d, meta)
    return detail(meta)


@router.post("/from_folder")
def create_from_folder(body: dict):
    folder = os.path.abspath(body["folder"])
    if not os.path.isdir(folder):
        raise HTTPException(400, "folder not found")
    files = sorted((f for f in os.listdir(folder) if f.lower().endswith(IMAGE_EXT)), key=natural_key)
    if not files:
        raise HTTPException(400, "no image_samples in folder")
    name = (body.get("name") or "").strip() or os.path.basename(folder)
    return _create(name, [(f, os.path.join(folder, f)) for f in files])


#브라우저: 파일 업로드로 만들기 (multipart: name, files[])
@router.post("/upload")
async def create_from_upload(request: Request):
    form = await request.form()
    name = (form.get("name") or "").strip()
    files = [f for f in form.getlist("files") if isinstance(f, UploadFile)]
    files = [f for f in files if (f.filename or "").lower().endswith(IMAGE_EXT)]
    if not files:
        raise HTTPException(400, "no image_samples")
    files.sort(key=lambda f: natural_key(f.filename or ""))
    if not name:
        first = files[0].filename or ""
        name = first.split("/")[0] if "/" in first else "untitled"
    sources = [(os.path.basename(f.filename or f"page{i}.png"), await f.read()) for i, f in enumerate(files)]
    return _create(name, sources)


@router.get("/{name}")
def get_project(name: str):
    return detail(load_meta(project_dir(name)))


@router.put("/{name}/state")
def put_state(name: str, body: dict):
    d = project_dir(name)
    with project_lock(name):
        meta = load_meta(d)
        if "contents" in body:
            meta["contents"] = body["contents"]
        save_meta(d, meta)
    return {"ok": True}


#인페인팅 결과 저장: 본문이 PNG 바이트 (임시 파일에 쓰고 바꿔치기)
@router.put("/{name}/erased/{file}")
async def put_erased(name: str, file: str, request: Request):
    d = project_dir(name)
    data = await request.body()
    if not data[1:4] == b"PNG":  # PNG 서명
        raise HTTPException(400, "expected PNG")
    with project_lock(name):
        meta = load_meta(d)
        if not any(p["file"] == file for p in meta["pages"]):
            raise HTTPException(404, "page not in project")
        os.makedirs(os.path.join(d, "erased"), exist_ok=True)
        path = os.path.join(d, "erased", file + ".png")
        with open(path + ".tmp", "wb") as f:
            f.write(data)
        os.replace(path + ".tmp", path)
        if file not in meta.setdefault("erased", []):
            meta["erased"].append(file)
        save_meta(d, meta)
    return {"url": f"/projects/{meta['name']}/file/erased/{file}.png"}


#인페인팅 결과 삭제 (DETECT 를 다시 하면 이전 결과는 무효)
@router.delete("/{name}/erased/{file}")
def delete_erased(name: str, file: str):
    d = project_dir(name)
    with project_lock(name):
        meta = load_meta(d)
        path = os.path.join(d, "erased", file + ".png")
        if os.path.isfile(path):
            os.remove(path)
        if file in meta.get("erased", []):
            meta["erased"].remove(file)
        save_meta(d, meta)
    return {"ok": True}


#검열 붓 (12-03): 쪽마다 가린 자리 PNG (검은 칸 = 가림, 투명 = 그대로). 에이전트·Codex 에 그림을 보낼 때 이 자리를 칠해서 보내고 받은 그림에는 원본을 다시 붙인다
#  gpt (12-04): Send GPT 로 받은 번역된 쪽 그림. 지운 그림이 없는 쪽의 Translated 보기·EXPORT 에 쓴다. 같은 길로 저장·삭제한다 (kind = 폴더 이름 = project.json 목록 이름)
LAYERS = ("censor", "gpt")


@router.put("/{name}/{kind}/{file}")
async def put_layer(name: str, kind: str, file: str, request: Request):
    if kind not in LAYERS:
        raise HTTPException(404, "unknown kind")
    d = project_dir(name)
    data = await request.body()
    if not data[1:4] == b"PNG":
        raise HTTPException(400, "expected PNG")
    with project_lock(name):
        meta = load_meta(d)
        if not any(p["file"] == file for p in meta["pages"]):
            raise HTTPException(404, "page not in project")
        os.makedirs(os.path.join(d, kind), exist_ok=True)
        path = os.path.join(d, kind, file + ".png")
        with open(path + ".tmp", "wb") as f:
            f.write(data)
        os.replace(path + ".tmp", path)
        if file not in meta.setdefault(kind, []):
            meta[kind].append(file)
        save_meta(d, meta)
    return {"url": f"/projects/{meta['name']}/file/{kind}/{file}.png"}


@router.delete("/{name}/{kind}/{file}")
def delete_layer(name: str, kind: str, file: str):
    if kind not in LAYERS:
        raise HTTPException(404, "unknown kind")
    d = project_dir(name)
    with project_lock(name):
        meta = load_meta(d)
        path = os.path.join(d, kind, file + ".png")
        if os.path.isfile(path):
            os.remove(path)
        if file in meta.get(kind, []):
            meta[kind].remove(file)
        save_meta(d, meta)
    return {"ok": True}


#가린 자리 (bool 배열, 쪽 크기) 또는 None
def censor_of(d, file):
    path = os.path.join(d, "censor", file + ".png")
    if not os.path.isfile(path):
        return None
    import numpy as np
    from PIL import Image
    a = np.array(Image.open(path).convert("RGBA"))[:, :, 3] > 0
    return a if a.any() else None


@router.get("/{name}/file/{kind}/{file}")
def get_file(name: str, kind: str, file: str):
    if kind not in ("pages", "erased") + LAYERS or "/" in file or "\\" in file or ".." in file:
        raise HTTPException(400, "bad path")
    path = os.path.join(project_dir(name), kind, file)
    if not os.path.isfile(path):
        raise HTTPException(404, "file not found")
    return FileResponse(path, headers={"Access-Control-Allow-Origin": "*"})


@router.delete("/{name}")
def delete_project(name: str):
    d = project_dir(name)
    shutil.rmtree(d, ignore_errors=True)
    return {"ok": True}
