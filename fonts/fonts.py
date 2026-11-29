import os, json, sys
from fontTools.ttLib import TTFont

#fonts/index.json 이 있으면 폴더를 훑지 않고 그걸 쓴다 (앱에서는 폴더가 읽기 전용일 수 있어서)
def _resource_dir():
    return getattr(sys, "_MEIPASS", os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

def _pick_fonts_dir():
    env = os.environ.get("KOHARU_FONTS")
    if env and os.path.isdir(env):
        return env
    bundled = os.path.join(_resource_dir(), "fonts")
    if os.path.isdir(bundled):
        return bundled
    return os.path.join(os.environ.get("LOCALAPPDATA", ""), "Koharu", "fonts", "google")

FONTS_DIR = _pick_fonts_dir()
INDEX = os.path.join(FONTS_DIR, "index.json")
SETS = os.path.join(FONTS_DIR, "sets.json")
_sets = None


#언어별 폰트 묶음 (sets.json): languages = 번역 언어 이름 → 묶음, sets = 묶음마다 {dialogue 대사 기본, big·small 효과음 Auto 의 큰 글씨·작은 글씨, sample 견본 글, fonts 설정에서 고를 수 있는 폰트}
#사용자 폰트 (fonts/user 폴더)가 있으면 모든 묶음의 목록 끝에 붙인다. 묶음의 prefer = {역할: 폰트} 에 적힌 폰트가 그 안에 있으면 그 역할(dialogue·big·small)의 기본 폰트로 삼는다
#(영어 묶음: 대사와 작은 효과음은 CC Wild Words. 유료 폰트라 앱에 못 넣어서, 사용자가 fonts/user 에 넣어 둔 PC 에서만 그렇게 되고 없으면 Kalam·Anton)
def font_sets():
    global _sets
    if _sets is None:
        _sets = json.load(open(SETS, encoding="utf-8")) if os.path.exists(SETS) else {"languages": {}, "sets": {}}
    users = [u["family"] for u in user_fonts()]
    if not users:
        return _sets
    sets = {}
    for k, s in _sets["sets"].items():
        sets[k] = {**s, "fonts": s["fonts"] + [u for u in users if u not in s["fonts"]], **{role: name for role, name in (s.get("prefer") or {}).items() if name in users}}
    return {"languages": _sets["languages"], "sets": sets}


USER_DIR = os.path.join(FONTS_DIR, "user")   # 사용자가 직접 넣는 폰트. 앱과 함께 배포하지 않는다 (git 과 설치 파일에서 빠짐)


#fonts/user 폴더의 ttf·otf → [{family, regular, bold}]. 같은 패밀리의 파일은 하나로 묶는다 (Regular·Roman 이 기본, Bold 가 굵은 것)
#폴더가 바뀌었을 때만 다시 읽는다 (효과음을 그릴 때마다 상자마다 불린다)
_user = (None, [])
def user_fonts():
    global _user
    if not os.path.isdir(USER_DIR):
        return []
    t = os.stat(USER_DIR).st_mtime
    if _user[0] != t:
        _user = (t, _read_user_fonts())
    return _user[1]


def _read_user_fonts():
    families = {}
    for f in sorted(os.listdir(USER_DIR)):
        if not f.lower().endswith((".ttf", ".otf")):
            continue
        try:
            font = TTFont(os.path.join(USER_DIR, f), lazy=True)
            family, sub = family_name(font), name_of(font, (17, 2))
            font.close()
        except Exception:
            continue
        families.setdefault(family or os.path.splitext(f)[0], []).append(((sub or "").lower(), f))
    out = []
    for family, files in families.items():
        pick = lambda *subs: next((f for sub, f in files if sub in subs), None)
        regular, bold = pick("regular", "roman", "book", "normal", "") or files[0][1], pick("bold")
        out.append({"family": family, "regular": f"user/{regular}", "bold": f"user/{bold}" if bold else None})
    return out


#번역 언어의 묶음. 묶음이 없는 언어는 한국어 묶음
#폰트 name 표에서 ids 순서대로 처음 읽히는 이름 (16·1 = 패밀리, 17·2 = 서브패밀리)
def name_of(font, ids):
    for want in ids:
        for rec in font["name"].names:
            if rec.nameID == want:
                try:
                    return rec.toUnicode()
                except Exception:
                    pass
    return None


def family_name(font):
    return name_of(font, (16, 1))


#[{family, regular, bold}] — regular/bold 는 FONTS_DIR 기준 상대 경로. 모든 언어의 폰트가 다 들어 있다 (언어별로 고르는 것은 sets.json)
def list_fonts():
    if os.path.exists(INDEX):
        fonts = json.load(open(INDEX, encoding="utf-8"))
        return fonts + [u for u in user_fonts() if u["family"] not in {f["family"] for f in fonts}]   # 앱에 든 폰트 + 사용자 폰트
    out = []
    for d in sorted(x for x in os.listdir(FONTS_DIR) if x != "user"):
        folder = os.path.join(FONTS_DIR, d)
        files = sorted(f for f in os.listdir(folder) if f.lower().endswith((".ttf", ".otf"))) if os.path.isdir(folder) else []
        if not files:
            continue
        try:
            font = TTFont(os.path.join(folder, files[0]), lazy=True)
            name = family_name(font) or d
            font.close()
        except Exception:
            continue
        pick = lambda key: next((f for f in files if key in f.lower()), None)
        regular = pick("regular") or pick("[wght]") or files[0]
        bold = pick("bold") if "bold" not in regular.lower() else None
        out.append({"family": name, "regular": f"{d}/{regular}", "bold": f"{d}/{bold}" if bold else None})
    try:
        json.dump(out, open(INDEX, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    except OSError:
        pass   # 읽기 전용 폴더면 캐시 없이 간다
    return out
