import { useEffect, useRef, useState } from "react";
import { API } from "@/api";
import { CLAUDE_CODE_MODELS, EFFORTS, type ChatWith, type Effort } from "./settings";

//CHAT 칸 (12-01): 오른쪽 TEXT 옆 탭. 쓴 글을 백엔드(/chat)가 이 PC 의 Claude Code 나 Codex 에 넘기고, 그쪽은 도구(Process/agents_tool.py)로 프로젝트를 고친다
//  답은 한 줄에 JSON 하나씩 흘러온다: session(이어 갈 대화) · text(글) · tool(도구를 부름) · tool_done(도구가 끝남) · done(끝)
//  도구가 프로젝트를 고치면 화면이 그 쪽을 다시 불러온다 (onTool). 일하는 동안 화면의 자동 저장은 멈춰 있다 (onStart ~ onEnd)
//도구가 도는 동안 CHAT 줄·아래 상태 줄에 보이는 글 (12-03): ~ing...
const DOING: Record<string, string> = {
  list_pages: "Listing pages", get_page: "Reading", view_page: "Viewing", add_boxes: "Adding boxes to", read_boxes: "Reading boxes on",
  set_translations: "Translating", set_words: "Fixing source text on", erase: "Erasing", delete_boxes: "Deleting boxes on", link_boxes: "Linking boxes on", reset_page: "Resetting", rotate_boxes: "Rotating boxes on", paint_mask: "Painting mask on", erase_mask: "Erasing mask on", clear_mask: "Clearing mask on", auto_mask: "Masking",
};

export type ChatSet = { chatWith: ChatWith; chatModel: string; chatCodexModel: string; chatEffort: Effort };
export type ChatTool = { name: string; page?: number; ok: boolean; changed: boolean; picture: boolean };
type Msg = { role: "user" | "assistant" | "tool" | "error"; text: string; id?: string; state?: "run" | "ok" | "fail" };
const pickCls = "h-7 rounded border bg-background px-1 text-xs outline-none hover:bg-muted";
const WITH_NAME: Record<ChatWith, string> = { claudecode: "Claude Code", codex: "Codex" };
//대화가 비어 있을 때 가운데에 띄우는 그림 (12-02, 사용자가 준 파일): frontend/public/chat/ 의 claude.gif(점 그림. 다리를 번갈아 들고 눈을 깜빡인다) · codex.mp4(검은 바탕의 움직이는 그림). 파일이 없으면 이름만 보인다
//  Claude 그림의 둥실거리기는 index.css 의 chat-bob 이 한다 (그림 파일 안에서 움직이면 점 단위로 툭툭 끊긴다)
const WITH_IMG: Record<ChatWith, string> = { claudecode: `${import.meta.env.BASE_URL}chat/claude.gif`, codex: `${import.meta.env.BASE_URL}chat/codex.mp4` };
//처음 안내문: 인사말 두 줄 + 채팅으로 시킬 수 있는 세 가지 (번역은 i18n.ts. 한국어의 세 가지 글은 사용자가 정한 그대로)
const INTRO = [
  "Hi, I'm the FastManga assistant.",
  "Here is what I can help with.",
  "Translation review: fixes wrong translations and corrects source text the detector misread.",
  "Missed text check: adds text boxes for text that was not detected.",
  "Inpainting check: finds spots that were not inpainted well and fixes them.",
];

//누구와 · 모델 · 생각 수준 고르는 칸 (CHAT 톱니바퀴와 그림 위 Agent detect 톱니바퀴가 같이 쓴다, 12-02)
//Codex 의 모델은 그 ChatGPT 계정에서 쓸 수 있는 것을 물어 온다 (Codex 를 골랐을 때 한 번)
export function AgentPicks({ set, onSet, busy }: { set: ChatSet; onSet: (patch: Partial<ChatSet>) => void; busy?: boolean }) {
  const who = set.chatWith;
  const [codexModels, setCodexModels] = useState<{ id: string; name: string }[] | null>(null);
  useEffect(() => {
    if (who !== "codex" || codexModels) return;
    fetch(`${API}/codex_cli/status`).then((r) => r.json()).then((s) => setCodexModels(s.models ?? [])).catch(() => setCodexModels([]));
  }, [who]);
  const listed = codexModels ?? [], shown = set.chatCodexModel && !listed.some((m) => m.id === set.chatCodexModel) ? [...listed, { id: set.chatCodexModel, name: set.chatCodexModel }] : listed;
  return (
    <>
      <select data-chat-with className={pickCls} value={who} disabled={busy} onChange={(e) => onSet({ chatWith: e.target.value as ChatWith })}>
        {(["claudecode", "codex"] as const).map((m) => <option key={m} value={m}>{WITH_NAME[m]}</option>)}
      </select>
      {who === "codex" ? (
        <select data-chat-model className={pickCls} value={set.chatCodexModel} onChange={(e) => onSet({ chatCodexModel: e.target.value })}>
          <option value="">default</option>
          {shown.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
        </select>
      ) : (
        <select data-chat-model className={pickCls} value={set.chatModel} onChange={(e) => onSet({ chatModel: e.target.value })}>
          {CLAUDE_CODE_MODELS.map((m) => <option key={m} value={m}>{m}</option>)}
        </select>
      )}
      <select data-chat-effort className={pickCls} value={set.chatEffort} onChange={(e) => onSet({ chatEffort: e.target.value as Effort })}>
        {EFFORTS.map((m) => <option key={m} value={m}>{m}</option>)}
      </select>
    </>
  );
}

export function Chat({ hidden, project, page, selected, source, target, ocr, set, onSet, onStart, onTool, onEnd, t, onText, onCollapse, ask, onStatus }: {
  hidden: boolean;
  ask?: { text: string; key: number; look?: number[] } | null; //화면이 대신 보내는 글 (Agent detect). look = 그림을 잘라 같이 보낼 상자
  project: string;
  page: number; //보고 있는 쪽 (1부터)
  selected: number[]; //그 쪽에서 고른 상자
  source: string; target: string; ocr: string;
  set: ChatSet; onSet: (patch: Partial<ChatSet>) => void; //톱니바퀴: 누구와 · 모델 · 생각 수준
  onStart: () => Promise<void>; //보내기 전: 화면의 값을 저장하고 자동 저장을 멈춘다
  onTool: (ev: ChatTool) => Promise<void>; //도구가 프로젝트를 고쳤다
  onStatus?: (text: string) => void; //아래 줄 글 (12-03: Codex 마스크를 칠하는 동안 Masking...)
  onEnd: (pictures: number[]) => Promise<void>; //끝: 다시 불러오고 자동 저장을 다시 켠다. pictures = 지운 그림이 바뀌었을 수 있는 쪽
  t: (s: string) => string;
  onText: () => void; //TEXT 탭으로
  onCollapse?: () => void;
}) {
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [menu, setMenu] = useState(false);
  const [noImg, setNoImg] = useState<Partial<Record<ChatWith, boolean>>>({});   //그림 파일이 없는 쪽
  const session = useRef<string | null>(null);   //그쪽의 대화 id. 다음 글은 이 대화를 이어 간다
  const run = useRef<{ id: string; stop: AbortController } | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const who = set.chatWith, model = who === "codex" ? set.chatCodexModel : set.chatModel;
  useEffect(() => { listRef.current?.scrollTo({ top: listRef.current.scrollHeight }); }, [msgs, busy, hidden]);
  const stop = () => {
    const r = run.current;
    if (!r) return;
    fetch(`${API}/chat/stop`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: r.id }) }).catch(() => {});
    r.stop.abort();
  };
  useEffect(() => stop, []);   //프로젝트를 나가면 멈춘다
  //상대를 바꾸면 그쪽의 새 대화로 시작한다. Claude Code 의 대화를 Codex 가 이어 갈 수는 없다
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    session.current = null;
    setMsgs([]);
  }, [who]);
  //화면이 대신 보내는 글 (12-02, 그림 위 상자 옆의 Agent detect 버튼): key 가 바뀔 때마다 한 번 보낸다
  const askedKey = useRef<number | null>(null);
  useEffect(() => {
    if (!ask || askedKey.current === ask.key) return;
    askedKey.current = ask.key;
    void send(ask.text, ask.look);
  }, [ask]);

  const send = async (asked?: string, look?: number[]) => {
    const text = (asked ?? input).trim();
    if (!text) return;
    if (busy) {
      if (asked) setMsgs((m) => [...m, { role: "error", text: t("Wait until the current reply is finished.") }]);
      return;
    }
    const mine = { id: `${Date.now()}-${Math.random().toString(36).slice(2)}`, stop: new AbortController() };
    run.current = mine;
    if (!asked) setInput("");
    setBusy(true);
    setMsgs((m) => [...m, { role: "user", text }]);
    const pictures = new Set<number>();
    try {
      await onStart();
      const r = await fetch(`${API}/chat`, {
        method: "POST", headers: { "Content-Type": "application/json" }, signal: mine.stop.signal,
        body: JSON.stringify({ id: mine.id, project, text, with: who, session: session.current, model, effort: set.chatEffort, page, selected, source, target, ocr, ...(look?.length ? { look } : {}) }),   //look = 그림을 잘라 같이 보낼 상자 (Agent detect)
      });
      if (!r.ok || !r.body) throw new Error(`${r.status} ${(await r.text()).slice(0, 200)}`);
      const reader = r.body.getReader(), dec = new TextDecoder();
      let buf = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        for (let i = buf.indexOf("\n"); i >= 0; i = buf.indexOf("\n")) {
          const row = buf.slice(0, i).trim();
          buf = buf.slice(i + 1);
          if (!row) continue;
          const ev = JSON.parse(row);
          if (ev.t === "session") session.current = ev.id ?? session.current;
          else if (ev.t === "text") setMsgs((m) => [...m, { role: "assistant", text: ev.text }]);
          else if (ev.t === "tool") {
            if ((ev.name === "erase" || ev.name === "delete_boxes" || ev.name === "reset_page") && ev.args?.page) pictures.add(Number(ev.args.page));
            const doing = `${DOING[ev.name] ?? "Working"}${ev.args?.page ? ` page ${ev.args.page}` : ""}...`;   //도구가 도는 동안 ~ing... (12-03, 사용자 결정): CHAT 줄과 아래 상태 줄
            onStatus?.(doing);
            setMsgs((m) => [...m, { role: "tool", id: ev.id, state: "run", text: doing }]);
          } else if (ev.t === "tool_done") {
            setMsgs((m) => m.map((x) => (x.id === ev.id ? { ...x, state: ev.ok ? "ok" : "fail", text: `${ev.name}${ev.page ? ` · ${ev.page}` : ""}` } : x)));   //끝나면 도구 이름 · 쪽
            onStatus?.(`${ev.name} ${ev.ok ? "done" : "failed"}`);
            if (ev.changed) await onTool(ev);
          } else if (ev.t === "done") {
            session.current = ev.session ?? null;
            if (ev.error) setMsgs((m) => [...m, { role: "error", text: ev.error }]);
          }
        }
      }
    } catch (e) {
      if (!mine.stop.signal.aborted) setMsgs((m) => [...m, { role: "error", text: (e as Error).message }]);
    } finally {
      setMsgs((m) => m.map((x) => (x.state === "run" ? { ...x, state: "fail" } : x)));   //멈췄을 때 돌던 도구 줄
      await onEnd([...pictures]).catch(() => {});
      if (run.current === mine) run.current = null;
      setBusy(false);
    }
  };

  return (
    <div data-chat className={`min-h-0 flex-1 flex-col ${hidden ? "hidden" : "flex"}`}>
      <div className="relative flex h-9 shrink-0 items-center border-b pr-2 text-[11px] font-semibold tracking-wide text-muted-foreground">
        <button type="button" data-text-tab className="h-full px-3 hover:bg-muted" onClick={onText}>TEXT</button>
        <span className="flex h-full items-center border-b-2 border-primary px-3 text-foreground">CHAT</span>
        <span className="flex-1" />
        <button type="button" data-chat-new disabled={busy || !msgs.length} className="mr-1 rounded border px-1.5 py-0.5 text-[10px] font-normal hover:bg-muted disabled:opacity-40" onClick={() => { session.current = null; setMsgs([]); }}>{t("New chat")}</button>
        <button type="button" data-chat-gear className="flex h-6 w-6 items-center justify-center rounded border text-muted-foreground hover:bg-muted" onClick={() => setMenu(!menu)} title={`${WITH_NAME[who]} · ${model || "default"} · ${set.chatEffort}`}>
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><circle cx="12" cy="12" r="3.4" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1l2.1-2.1M17 7l2.1-2.1" /></svg>
        </button>
        {menu && (
          <span data-chat-menu className="absolute right-2 top-9 z-20 flex w-44 flex-col gap-1.5 rounded-lg border bg-background p-2 font-normal shadow-md">
            <AgentPicks set={set} onSet={onSet} busy={busy} />
          </span>
        )}
        {onCollapse && <button type="button" className="ml-1 rounded px-1 text-[10px] hover:bg-muted" onClick={onCollapse} title="Collapse">▶</button>}
      </div>

      <div ref={listRef} data-chat-list className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto p-2 text-xs">
        {/* 대화가 비어 있을 때: 위에 안내문, 가운데에 지금 상대의 그림 (Claude Code 면 Claude 그림, Codex 면 Codex 그림) */}
        {!msgs.length && !busy && (
          <>
            <div data-chat-intro className="mr-6 space-y-1.5 rounded-lg bg-muted px-2.5 py-2 leading-relaxed">
              {INTRO.map((s) => <p key={s}>{t(s)}</p>)}
            </div>
            <div data-chat-who={who} className="flex min-h-24 flex-1 flex-col items-center justify-center gap-2 text-muted-foreground">
              {/* Codex 영상은 바탕이 검정이라, 화이트 모드에서는 색을 뒤집어 흰 바탕에 섞고 블랙 모드에서는 검정을 빼고 섞는다 */}
              {!noImg[who] && (who === "codex"
                ? <span key="codex" className="block h-36 w-36 overflow-hidden">   {/* 가장자리를 조금 잘라 낸다 (영상 구석의 작은 점) */}
                    {/* contrast 로 바탕(거의 검정)을 완전한 검정으로 만든 뒤 섞어야 네모 자국이 안 남는다 */}
                    <video data-chat-logo src={WITH_IMG.codex} autoPlay loop muted playsInline className="h-full w-full scale-110 object-cover contrast-125 invert mix-blend-multiply dark:invert-0 dark:mix-blend-screen" onError={() => setNoImg((n) => ({ ...n, codex: true }))} />
                  </span>
                : <img data-chat-logo key="claude" src={WITH_IMG.claudecode} alt="" className="h-16 w-auto animate-[chat-bob_1.8s_ease-in-out_infinite] [image-rendering:pixelated]" onError={() => setNoImg((n) => ({ ...n, claudecode: true }))} />)}
              <span className="text-[11px] font-medium">{WITH_NAME[who]}</span>
            </div>
          </>
        )}
        {msgs.map((m, i) =>
          m.role === "tool" ? (
            <div key={i} data-chat-tool={m.state} className="flex items-center gap-1.5 font-mono text-[10px] text-muted-foreground">
              <span className={m.state === "run" ? "animate-pulse" : m.state === "fail" ? "text-destructive" : ""}>{m.state === "run" ? "●" : m.state === "fail" ? "✕" : "✓"}</span>
              <span>{m.text}</span>
            </div>
          ) : (
            <div key={i} data-chat-msg={m.role} className={`whitespace-pre-wrap break-words rounded-lg px-2.5 py-1.5 leading-relaxed ${m.role === "user" ? "ml-6 bg-primary text-primary-foreground" : m.role === "error" ? "border border-destructive/50 text-destructive" : "mr-6 bg-muted"}`}>{m.text}</div>
          ),
        )}
        {busy && <div data-chat-busy className="animate-pulse px-1 text-muted-foreground">…</div>}
      </div>

      <div className="flex shrink-0 items-end gap-1.5 border-t p-2">
        <textarea data-chat-input rows={2} value={input} placeholder={t("Message")} className="min-h-0 flex-1 resize-none rounded-lg border bg-background px-2 py-1.5 text-xs outline-none focus:border-primary"
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void send(); } }} />
        {busy
          ? <button type="button" data-chat-stop className="h-8 rounded-lg border px-2.5 text-xs hover:bg-muted" onClick={stop}>{t("Stop")}</button>
          : <button type="button" data-chat-send disabled={!input.trim()} className="h-8 rounded-lg bg-primary px-2.5 text-xs text-primary-foreground disabled:opacity-40" onClick={() => void send()}>{t("Send")}</button>}
      </div>
    </div>
  );
}
