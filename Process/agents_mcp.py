#Claude Code 가 띄우는 작은 프로그램 (MCP 서버, 표준 입출력으로 한 줄에 JSON 하나씩). 도구 목록과 도구 호출을 앱 백엔드에 그대로 넘긴다 (12-01)
#  python agents_mcp.py <백엔드 주소> <프로젝트 이름>
#  표준 라이브러리만 쓴다 (설치본 파이썬은 packages 를 안 봐도 되게). 프로젝트 이름이 여기서 정해져서 모델은 그 프로젝트만 만질 수 있다
import sys, json, urllib.request

BASE, PROJECT = sys.argv[1], sys.argv[2]
OPEN = urllib.request.build_opener(urllib.request.ProxyHandler({}))   # 내 컴퓨터의 백엔드로 가는 요청이라 프록시를 안 거친다


def post(path, body):
    req = urllib.request.Request(BASE + path, json.dumps(body).encode("utf-8"), {"Content-Type": "application/json"})
    with OPEN.open(req, timeout=1800) as r:
        return json.loads(r.read())


def answer(m):
    method, p = m.get("method"), m.get("params") or {}
    if method == "initialize":
        return {"protocolVersion": p.get("protocolVersion", "2025-06-18"), "capabilities": {"tools": {}}, "serverInfo": {"name": "fastmanga", "version": "1"}}
    if method == "tools/list":
        return {"tools": post("/chat/tools", {})}
    if method == "tools/call":
        try:
            return post("/chat/tool", {"project": PROJECT, "tool": p.get("name"), "args": p.get("arguments") or {}})
        except Exception as e:   # 백엔드에 못 닿음: 모델이 읽을 수 있게 도구 오류로 돌려준다
            return {"content": [{"type": "text", "text": f"Error: the app did not answer ({e})"}], "isError": True}
    if method == "ping":
        return {}
    return None


for raw in sys.stdin.buffer:
    try:
        m = json.loads(raw)
    except ValueError:
        continue
    if not isinstance(m, dict) or "id" not in m:   # 알림(initialized 등)에는 답하지 않는다
        continue
    try:
        res = answer(m)
        reply = {"result": res} if res is not None else {"error": {"code": -32601, "message": "method not found"}}
    except Exception as e:
        reply = {"error": {"code": -32603, "message": str(e)}}
    sys.stdout.buffer.write(json.dumps({"jsonrpc": "2.0", "id": m["id"], **reply}).encode("utf-8") + b"\n")
    sys.stdout.buffer.flush()
