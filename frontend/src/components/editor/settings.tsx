import { memo, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { API } from "@/api";
import { FontPicker } from "./fontpicker";
import { UI_LANGS, defaultUi, langName, translator, type UiLang } from "./i18n";
import { SHORTCUTS, comboOf, keyOf, showKey } from "./shortcuts";
import type { FontChoice } from "../../Project";

//설정 창 (오른쪽 아래 ⚙ SETTINGS 버튼으로 연다). 코하루처럼 왼쪽에 영역 탭, 오른쪽에 그 영역의 설정
type Lang = string; //Gemini 에 그대로 넘기는 영어 언어명

//localModel 은 앱이 직접 받아 이 PC 에서 돌리는 모델 (백엔드 Process/local_llm.py)
//키들은 설정과 따로 localStorage 에 저장한다
export type Provider = "gemini" | "chatgpt" | "claude" | "openai" | "local";
export type Via = "api" | "claudecode" | "codex";   //번역 방식 (12-01): api = 아래 provider 와 키, claudecode·codex = 이 PC 에 깔린 Claude Code·Codex 의 구독 로그인 (키 없음)
export const VIAS: { id: Via; label: string }[] = [{ id: "api", label: "API" }, { id: "claudecode", label: "Claude Code" }, { id: "codex", label: "Codex" }];
export const CLAUDE_CODE_MODELS = ["sonnet", "haiku", "opus", "fable"];   //Claude Code 의 모델 별명: 버전 없이 적으면 Claude Code 가 그 계열의 최신 모델로 보낸다
export type OcrModel = "paddle" | "hayai";
export type InpaintModel = "lama" | "flux";   //글자를 지우는 모델. flux = FLUX.3 Klein (처음 고를 때 받는다). Codex 는 설정에서 뺐다 (12-02: 효과음 그리기가 Codex 면 그 상자는 지우기까지 Codex 가 한 번에 한다)
export type RenderMethod = "font" | "codex";   //효과음을 그리는 방식. codex = 원본 상자를 보내 원문을 지우고 번역문을 원문 스타일로 쓰게 한다 (그 상자는 지우지 않는다)
export type EraseModel = "lama" | "flux";   //TEXT 칸 Erase 가 쓰는 모델 (12-03: Codex 를 빼고 LaMa 를 넣음)
export type ChatWith = "claudecode" | "codex";   //CHAT 의 상대: 이 PC 에 깔린 Claude Code 또는 Codex
//글자 크기 분류: 글자 크기 ÷ 쪽 폭이 5% 이상 = large (큰 글씨), 나머지(크기를 모를 때 포함) = small (작은 글씨)
export type SizeClass = "large" | "small";
export const SIZES: SizeClass[] = ["large", "small"];
export const SIZE_LABEL: Record<SizeClass, string> = { large: "Big text", small: "Small text" };
export const sizeClass = (size: number | undefined, pageW: number): SizeClass => (size && pageW && size / pageW >= 0.05 ? "large" : "small");
export type Effort = "low" | "medium" | "high";
export const EFFORTS: Effort[] = ["low", "medium", "high"];
//효과음 Codex 그리기 (12-03): 맡는 모델(비면 gpt-6-astra) · 생각 수준 · 그림 모델. 서버가 생각 수준은 xhigh·max 까지 받는다. 그림 모델 칸은 서버가 안 보는 것 같다 (없는 이름도 그려 줌)
export const RENDER_EFFORTS = ["low", "medium", "high", "xhigh", "max"] as const;
export const IMAGE_MODELS = [{ id: "gpt-image-2.6-flare", name: "Flare (fast)" }, { id: "gpt-image-2.6-sunburst", name: "Sunburst (best)" }] as const;
export const IMAGE_QUALITIES = ["auto", "low", "medium", "high", "max"] as const;   //그림 품질 (12-03)
export type CodexSet = { image: (typeof IMAGE_MODELS)[number]["id"]; quality: (typeof IMAGE_QUALITIES)[number]; note?: string };   //Render 톱니바퀴 · 효과음 그리기 Codex: 그림 모델 · Quality · 사용자 요구사항(note, 12-03)
export type CodexHost = { model: string; effort: (typeof RENDER_EFFORTS)[number] };   //Codex 그림 요청을 맡는 모델과 생각 수준 (설정 창, 기본 gpt-6.2-sol · high)
export type AppSettings = {
  source: Lang; target: Lang; pagesPerCall: number; ocr: OcrModel; ui: UiLang;   //pagesPerCall: 번역 요청 한 번에 보내는 쪽 수   //ui: 설정 창의 화면 언어
  theme: "light" | "dark";   //화면 모드 (12-02): light = 화이트 모드, dark = 블랙 모드(12-03 부터 기본). html 에 dark 클래스를 붙여 index.css 의 색 묶음을 바꾼다
  //효과음 글자 크기(큰·작은)마다 고른다 (12-01). renderBy = 효과음을 그리는 방식, renderFont = 그 크기의 효과음 폰트 (비면 언어 기본값. 효과음 폰트가 Auto 일 때 쓴다)
  thresholds: { text: number; sfx: number };   //탐지 문턱값: 대사 · 효과음 (설정 창 Models 탭 Thresholds, 12-09)
  inpaintWith: InpaintModel; brushWith: InpaintModel;   //지우기 모델 하나 (12-03, 큰·작은 글씨로 나누던 것을 합침) · 지우기 붓의 모델 (붓 옆에서 고른다)
  renderBy: Record<SizeClass, RenderMethod>; renderFont: Record<SizeClass, string>;
  eraseWith: EraseModel;   //TEXT 칸의 Erase 버튼이 쓰는 모델. 버튼 옆 톱니바퀴로 고른다
  renderWith: RenderMethod;   //TEXT 칸의 Render 버튼이 쓰는 방식. 버튼 옆 톱니바퀴로 고른다
  renderCodex: CodexSet;   //효과음을 Codex 로 그릴 때의 그림 모델 · Quality. 설정 창과 Render 톱니바퀴가 같은 값을 쓴다
  codexHost: CodexHost;   //Codex 그림 요청을 맡는 모델 · 생각 수준 (설정 창 Models 탭)
  chatWith: ChatWith; chatModel: string; chatCodexModel: string; chatEffort: Effort;
  //CHAT 칸: 누구와(claudecode · codex), Claude Code 모델(별명), Codex 모델(비면 계정 기본), 생각 수준. CHAT 칸의 톱니바퀴로 고른다
  via: Via; claudeCodeModel: string; codexModel: string; codexEffort: Effort;   //claudeCodeModel: CLAUDE_CODE_MODELS 의 별명. codexModel: 비면 그 ChatGPT 계정의 기본 모델
  provider: Provider; model: string; model2: string; gptModel: string; claudeModel: string; claudeEffort: Effort; openaiUrl: string; openaiModel: string; localModel: string;
  apiKey: string; gptKey: string; claudeKey: string; openaiKey: string;
  seen: string[];   //이미 본 설명창 (guide.tsx 의 GuideId, 11-30). 한 번 본 것은 다시 안 띄운다
  keys: Record<string, string>;   //사용자가 바꾼 단축키 { 동작 id: 키 } (shortcuts.ts, 11-30). 없는 동작은 기본 키
};

export const PROVIDERS: Record<Provider, { label: string; url: string; models: string[]; keyUrl: string }> = {
  gemini: { label: "Gemini", url: "", models: ["gemini-3.5-flash", "gemini-3.6-flash", "gemini-3.7-flash", "gemini-3.8-flash", "gemini-3.5-flash-lite"], keyUrl: "https://aistudio.google.com/apikey" },
  chatgpt: { label: "ChatGPT", url: "https://api.openai.com/v1", models: ["gpt-6-luna", "gpt-6-sol", "gpt-6-astra", "gpt-5.4", "gpt-5.2", "gpt-5.1"], keyUrl: "https://platform.openai.com/api-keys" },
  claude: { label: "Claude", url: "", models: ["claude-sonnet-5-5", "claude-haiku-5-5", "claude-opus-5-5"], keyUrl: "https://platform.claude.com/settings/keys" },
  openai: { label: "OpenAI", url: "", models: [], keyUrl: "" },
  local: { label: "Local", url: "", models: [], keyUrl: "" },
};
//provider 별로 쓰는 설정 칸
const FIELDS = {
  gemini: { model: "model", key: "apiKey" },
  chatgpt: { model: "gptModel", key: "gptKey" },
  claude: { model: "claudeModel", key: "claudeKey" },
} as const;

//구독 방식: 이 PC 의 Claude Code / Codex 가 깔려 있는지·로그인돼 있는지 (백엔드 /claude_cli/status, /codex_cli/status). Codex 는 이 계정의 모델 목록도 같이 온다
export type CliState = { installed: boolean; logged_in: boolean; plan: string | null; models: { id: string; name: string; default: boolean }[] };
//계정 칸 (12-03): Models 탭 맨 위에 Claude Code · Codex 를 한 줄씩. 그림은 CHAT 칸과 같은 파일 (Codex 영상은 바탕이 검정이라 CHAT 칸처럼 섞고, 가운데 공만 크게 잘라 보인다)
const CLI_LOGO = { claude: `${import.meta.env.BASE_URL}chat/claude.gif`, codex: `${import.meta.env.BASE_URL}chat/codex.mp4` };
function CliStatus({ t, kind, onState }: { t: (s: string, vars?: Record<string, string | number>) => string; kind: "claude" | "codex"; onState?: (s: CliState) => void }) {
  const [st, setSt] = useState<CliState | null>(null);
  const [busy, setBusy] = useState<"login" | "logout" | null>(null);   //로그인 · 로그아웃 중 (12-03)
  const [err, setErr] = useState("");
  const name = kind === "claude" ? "Claude Code" : "Codex";
  const put = (s: CliState) => { setSt(s); onState?.(s); };
  useEffect(() => {
    const none = { installed: false, logged_in: false, plan: null, models: [] };
    fetch(`${API}/${kind}_cli/status`).then((r) => r.json()).catch(() => none).then(put);
  }, [kind]);
  //로그인 = 그 프로그램이 브라우저를 열고, 브라우저에서 끝낼 때까지 기다린다. 로그아웃 = 바로
  const account = (action: "login" | "logout") => {
    setBusy(action); setErr("");
    fetch(`${API}/cli/${kind}/${action}`, { method: "POST" }).then(async (r) => { if (!r.ok) throw new Error((await r.json().catch(() => null))?.detail ?? r.statusText); return r.json(); })
      .then(put).catch((e) => setErr((e as Error).message)).finally(() => setBusy(null));
  };
  const ok = !!st?.logged_in;
  const text = busy === "login" ? t("Logging in... finish in the browser") : busy === "logout" ? t("Logging out...")
    : !st ? t("Checking...") : !st.installed ? t("Not installed on this PC") : !st.logged_in ? t("Not logged in") : t("Logged in ({plan})", { plan: st.plan ?? "?" });
  const btn = "h-7 shrink-0 rounded-md border px-3 text-xs font-medium text-foreground hover:bg-muted";
  return (
    <div data-cli-row={kind} className="flex flex-wrap items-center gap-3 py-1.5">
      {kind === "codex"
        ? <span className="block h-9 w-9 shrink-0 overflow-hidden"><video src={CLI_LOGO.codex} autoPlay loop muted playsInline className="h-full w-full origin-[47%_42%] scale-[1.8] object-cover object-[47%_42%] brightness-150 contrast-150 invert mix-blend-multiply dark:invert-0 dark:mix-blend-screen" /></span>
        : <img src={CLI_LOGO.claude} alt="" className="h-9 w-9 shrink-0 object-contain [image-rendering:pixelated]" />}
      <span className="w-24 shrink-0 text-sm font-medium">{name}</span>
      <p data-cli-status={busy ?? (!st ? "checking" : ok ? "ok" : "no")} className={`min-w-0 flex-1 text-[11px] font-medium ${busy || !st ? "text-muted-foreground" : ok ? "text-green-600" : "text-red-500"}`}>{text}</p>
      {st?.installed && !busy && <button type="button" data-cli-account={ok ? "logout" : "login"} className={btn} onClick={() => account(ok ? "logout" : "login")}>{t(ok ? "Log out" : "Log in")}</button>}
      {busy === "login" && <button type="button" data-cli-account="cancel" className={btn} onClick={() => fetch(`${API}/cli/${kind}/cancel`, { method: "POST" })}>{t("Cancel")}</button>}
      {err && <p data-cli-error className="w-full pl-12 text-[11px] text-red-500">{err}</p>}
    </div>
  );
}

export const LOCAL_MODELS: { id: string; name: string; size: string }[] = [
  { id: "qwen3.5-9b", name: "Qwen 3.5 9B", size: "5.7 GB" },
  { id: "qwen3.5-9b-uncensored", name: "Qwen 3.5 9B Uncensored", size: "5.6 GB" },
  { id: "qwen3.6-27b-uncensored", name: "Qwen 3.6 27B Uncensored", size: "15 GB" },
  { id: "qwen3.6-35b-a3b-uncensored", name: "Qwen 3.6 35B A3B Uncensored", size: "23 GB" },
  { id: "vntl-llama3-8b", name: "VNTL Llama 3 8B v2", size: "5.7 GB" },
  { id: "gemma4-e2b-it", name: "Gemma 4 E2B Instruct", size: "2.6 GB" },
  { id: "gemma4-e4b-it", name: "Gemma 4 E4B Instruct", size: "4.2 GB" },
  { id: "gemma4-12b-it", name: "Gemma 4 12B Instruct", size: "6.7 GB" },
  { id: "gemma4-26b-a4b-it", name: "Gemma 4 26B A4B Instruct", size: "14 GB" },
  { id: "gemma4-31b-it", name: "Gemma 4 31B Instruct", size: "17 GB" },
];

export const PAGES_PER_CALL = 30;   //번역 요청 한 번에 보내는 쪽 수의 기본값
export const DEFAULT_SETTINGS: AppSettings = {
  source: "Japanese", target: "Korean", pagesPerCall: PAGES_PER_CALL, ocr: "hayai", ui: defaultUi(), theme: "dark", thresholds: { text: 0.25, sfx: 0.4 },
  inpaintWith: "lama", brushWith: "lama", renderBy: { large: "font", small: "font" }, renderFont: { large: "", small: "" }, eraseWith: "flux", renderWith: "font", renderCodex: { image: "gpt-image-2.6-flare", quality: "auto" }, codexHost: { model: "gpt-6.2-sol", effort: "high" },
  chatWith: "claudecode", chatModel: "sonnet", chatCodexModel: "", chatEffort: "low",
  via: "api", claudeCodeModel: "sonnet", codexModel: "", codexEffort: "medium",
  provider: "gemini", model: "gemini-3.5-flash-lite", model2: "gemini-3.6-flash", gptModel: "gpt-6-luna", claudeModel: "claude-sonnet-5-5", claudeEffort: "medium", openaiUrl: "", openaiModel: "", localModel: "gemma4-12b-it",
  apiKey: "", gptKey: "", claudeKey: "", openaiKey: "",
  seen: [], keys: {},
};

export const translateTarget = (s: AppSettings): { model: string; model2?: string; baseUrl?: string; local?: boolean; provider?: "claude" | "claude_cli" | "codex"; effort?: Effort; headers: Record<string, string> } => {
  const key = (k: string): Record<string, string> => (k ? { "X-Api-Key": k } : {});
  if (s.via === "claudecode") return { model: s.claudeCodeModel, provider: "claude_cli", effort: s.claudeEffort, headers: {} };   //구독: 키를 안 보낸다
  if (s.via === "codex") return { model: s.codexModel, provider: "codex", effort: s.codexEffort, headers: {} };
  if (s.provider === "chatgpt") return { model: s.gptModel, baseUrl: PROVIDERS.chatgpt.url, headers: key(s.gptKey) };
  if (s.provider === "claude") return { model: s.claudeModel, provider: "claude", effort: s.claudeEffort, headers: key(s.claudeKey) };
  if (s.provider === "openai") return { model: s.openaiModel, baseUrl: s.openaiUrl, headers: key(s.openaiKey) };
  if (s.provider === "local") return { model: s.localModel, local: true, headers: {} };
  return { model: s.model, model2: s.model2, headers: key(s.apiKey) };   //Gemini: model 이 실패(429·5xx)하면 model2 로
};

//설정은 브라우저 localStorage 에 남긴다 (앱을 껐다 켜도 유지). API 키는 따로 저장
const SETTINGS_STORAGE = "manga_settings";
export const loadSettings = (): Partial<AppSettings> & { fontFamily?: string; sfxFontFamily?: string } => {
  try { return JSON.parse(localStorage.getItem(SETTINGS_STORAGE) ?? "{}"); } catch { return {}; }
};
export const saveSettings = (s: AppSettings, fontFamily: string, sfxFontFamily: string) => {
  try {
    const { apiKey: _k, gptKey: _g, claudeKey: _c, openaiKey: _o, ...rest } = s;
    localStorage.setItem(SETTINGS_STORAGE, JSON.stringify({ ...rest, fontFamily, sfxFontFamily }));
  } catch { /* 저장 못 해도 동작엔 지장 없음 */ }
};

export const loadKey = (p: Provider) => { try { return localStorage.getItem(`${p}_api_key`) ?? ""; } catch { return ""; } };
const saveKey = (p: Provider, k: string) => { try { k ? localStorage.setItem(`${p}_api_key`, k) : localStorage.removeItem(`${p}_api_key`); } catch { /* 저장 못 해도 동작엔 지장 없음 */ } };

//설정 창의 값 전부(설정·폰트 이름·API 키)를 앱 폴더의 settings.json 에 둔다 (백엔드 /settings). 앱 주소가 바뀌어도 남는다
export type SavedSettings = AppSettings & { fontFamily: string; sfxFontFamily: string };
export const fetchSaved = (): Promise<Partial<SavedSettings>> => fetch(`${API}/settings`).then((r) => r.json());
export const postSaved = async (data: SavedSettings) => {
  const r = await fetch(`${API}/settings`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });
  if (!r.ok) throw new Error(`settings: ${r.status}`);
};

//저장 버튼: Gemini 키는 백엔드로도 보내 .env 에 저장 (앱을 껐다 켜도 서버가 이 키를 쓴다)
const postApiKey = async (k: string) => {
  const body = new FormData();
  body.append("api_key", k);
  const r = await fetch(`${API}/api_key`, { method: "POST", body });
  if (!r.ok) throw new Error(`${r.status}`);
};

//Show/Hide 버튼용 눈 아이콘 (off = 사선)
function EyeIcon({ off }: { off: boolean }) {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" />
      <circle cx="12" cy="12" r="3" />
      {off && <line x1="3" y1="3" x2="21" y2="21" />}
    </svg>
  );
}

//Gemini 는 언어를 가리지 않으니 넉넉히. 값 = 영어 이름 (표시는 화면 언어로, i18n.langName)
const LANGS: Lang[] = [
  "Japanese", "Korean", "English", "Chinese (Simplified)", "Chinese (Traditional)",
  "Spanish", "French", "German", "Italian", "Portuguese", "Russian", "Ukrainian", "Polish", "Dutch",
  "Swedish", "Norwegian", "Danish", "Finnish", "Czech", "Hungarian", "Romanian", "Greek", "Turkish",
  "Arabic", "Hebrew", "Persian", "Hindi", "Bengali", "Urdu", "Tamil",
  "Vietnamese", "Thai", "Indonesian", "Malay", "Filipino", "Burmese", "Khmer", "Mongolian",
];

type Tab = "language" | "models" | "shortcuts";
const TABS: { id: Tab; label: string }[] = [   //label 은 영어 (그릴 때 화면 언어로 바꾼다)
  { id: "language", label: "Language" },
  { id: "models", label: "Models" },
  { id: "shortcuts", label: "Shortcuts" },
];

//Shortcuts 탭 (11-30): 동작마다 지금 키. 키 칸을 누른 뒤 새 키를 누르면 바뀐다 (Esc = 그만두기). 다른 동작이 쓰는 키면 안 바꾸고 알려 준다
function ShortcutSettings({ keys, onChange, t }: { keys: Record<string, string>; onChange: (k: Record<string, string>) => void; t: (s: string) => string }) {
  const [rec, setRec] = useState<string | null>(null);   //새 키를 기다리는 동작
  const [clash, setClash] = useState("");
  useEffect(() => {
    if (!rec) return;
    const onKey = (e: KeyboardEvent) => {   //설정 창의 Esc(닫기)보다 먼저 잡는다
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.key === "Escape") { setClash(""); return setRec(null); }
      const combo = comboOf(e);
      if (!combo) return;
      const other = SHORTCUTS.find((x) => x.id !== rec && keyOf(keys, x.id) === combo);
      if (other) return setClash(`${showKey(combo)} = ${t(other.label)}`);
      setClash("");
      onChange({ ...keys, [rec]: combo });
      setRec(null);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [rec, keys]);
  const groups = [...new Set(SHORTCUTS.map((x) => x.group))];
  return (
    <div data-shortcuts className="py-3">
      <div className="mb-2 flex items-center justify-between">
        <p className="text-[11px] text-muted-foreground">{t("Click a key, then press the new key. Esc cancels.")}</p>
        <button type="button" data-keys-reset className="h-7 rounded-lg border px-2 text-xs hover:bg-muted disabled:opacity-40" disabled={!Object.keys(keys).length} onClick={() => { setRec(null); setClash(""); onChange({}); }}>{t("Reset")}</button>
      </div>
      {clash && <p className="mb-2 text-[11px] font-medium text-red-500">{t("Already used")}: {clash}</p>}
      {groups.map((g) => (
        <div key={g} className="mb-3">
          <div className="mb-1 text-[11px] font-semibold tracking-wide text-muted-foreground">{t(g).toUpperCase()}</div>
          {SHORTCUTS.filter((x) => x.group === g).map((x) => (
            <div key={x.id} className="flex items-center justify-between py-1 text-sm">
              <span>{t(x.label)}</span>
              <button type="button" data-key={x.id} className={`h-7 min-w-24 rounded-md border px-2 text-xs ${rec === x.id ? "border-primary bg-accent" : keys[x.id] ? "border-primary/60 bg-background" : "bg-muted hover:bg-background"}`}
                onClick={() => { setClash(""); setRec(rec === x.id ? null : x.id); }}>{rec === x.id ? t("Press a key...") : showKey(keyOf(keys, x.id))}</button>
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

const selectCls = "h-8 rounded-lg border bg-background px-2 text-sm outline-none hover:bg-muted focus:border-primary focus:ring-2 focus:ring-primary/20";

//한 줄: 이름 + 오른쪽에 드롭다운들 (여러 개면 세로로 쌓인다. 예: Codex 를 고르면 그 아래에 모델·생각 수준)
function PickRow({ label, children }: { label: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 py-1.5 text-sm">
      <span className="pt-1.5">{label}</span>
      <span className="flex w-64 min-w-0 flex-col gap-1.5">{children}</span>
    </div>
  );
}

//효과음 그리기 Codex 를 골랐을 때의 두 칸: 그림 모델 · Quality
function CodexPick({ name, value, onChange }: { name: string; value: CodexSet; onChange: (patch: Partial<CodexSet>) => void }) {
  return (
    <>
      <select data-codex-image={name} className={`${selectCls} w-full`} value={value.image} onChange={(e) => onChange({ image: e.target.value as CodexSet["image"] })}>
        {IMAGE_MODELS.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
      </select>
      <select data-codex-quality={name} className={`${selectCls} w-full`} value={value.quality} onChange={(e) => onChange({ quality: e.target.value as CodexSet["quality"] })}>
        {IMAGE_QUALITIES.map((m) => <option key={m} value={m}>Quality {m}</option>)}
      </select>
    </>
  );
}

//영역 안의 한 묶음: 제목 + 설명 + 내용
function Section({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="border-b py-4 first:pt-0 last:border-b-0">
      <h3 className="text-sm font-semibold">{title}</h3>
      {hint && <p className="mt-0.5 text-[11px] text-muted-foreground">{hint}</p>}
      <div className="mt-3">{children}</div>
    </section>
  );
}

//문턱값 칸 (0.1 ~ 0.95): 치는 동안은 그대로 두고 맞는 값일 때만 설정에 넣는다. 칸을 벗어나면 설정 값으로 되돌린다
function ThInput({ name, value, onChange }: { name: string; value: number; onChange: (v: number) => void }) {
  const [str, setStr] = useState(String(value));
  useEffect(() => setStr(String(value)), [value]);
  return (
    <input data-threshold={name} className={`${selectCls} w-20 text-right`} type="number" min={0.1} max={0.95} step={0.05} value={str}
      onChange={(e) => { setStr(e.target.value); const v = Number(e.target.value); if (v >= 0.1 && v <= 0.95) onChange(v); }}
      onBlur={() => setStr(String(value))} />
  );
}

//한 줄 설정: 왼쪽 라벨, 오른쪽 입력
function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="flex items-center justify-between gap-4 py-1.5 text-sm">
      <span>{label}</span>
      <span className="flex min-w-0 items-center gap-1">{children}</span>
    </label>
  );
}

//API 키 입력칸 + Show/Hide
function KeyInput({ value, placeholder, onChange, t }: { value: string; placeholder: string; onChange: (k: string) => void; t: (s: string) => string }) {
  const [show, setShow] = useState(false);
  return (
    <div className="flex items-center gap-1">
      <input
        className={`${selectCls} w-64 min-w-0 font-mono`}
        type={show ? "text" : "password"}
        placeholder={placeholder}
        autoComplete="off"
        spellCheck={false}
        value={value}
        onChange={(e) => onChange(e.target.value.trim())}
      />
      <button className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border hover:bg-muted" onClick={() => setShow(!show)} title={t(show ? "Hide" : "Show")}>
        <EyeIcon off={show} />
      </button>
    </div>
  );
}

//칸 이름 옆 작은 ? (12-03, 사용자 요청): 마우스를 올리면(또는 눌러 포커스) 설명 상자가 뜬다
function Help({ text }: { text: string }) {
  return (
    <span data-help-tip tabIndex={0} className="group relative inline-flex h-4 w-4 cursor-help items-center justify-center rounded border text-[10px] leading-none text-muted-foreground outline-none hover:bg-muted">
      ?
      <span className="absolute left-5 top-0 z-50 hidden w-60 rounded-lg border bg-popover p-2 text-xs font-normal leading-snug text-popover-foreground shadow-md group-hover:block group-focus:block">{text}</span>
    </span>
  );
}

//Codex 그림 요청을 맡는 모델(그 ChatGPT 계정의 목록)과 생각 수준 (12-03)
function HostPick({ value, onChange }: { value: CodexHost; onChange: (patch: Partial<CodexHost>) => void }) {
  const [models, setModels] = useState<{ id: string; name: string }[]>([]);
  useEffect(() => { fetch(`${API}/codex_cli/status`).then((r) => r.json()).then((st) => setModels(st.models ?? [])).catch(() => {}); }, []);
  const shown = value.model && !models.some((m) => m.id === value.model) ? [...models, { id: value.model, name: value.model }] : models;
  return (
    <>
      <select data-codex-host className={`${selectCls} w-full`} value={value.model} onChange={(e) => onChange({ model: e.target.value })}>
        {shown.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
      </select>
      <select data-codex-host-effort className={`${selectCls} w-full`} value={value.effort} onChange={(e) => onChange({ effort: e.target.value as CodexHost["effort"] })}>
        {RENDER_EFFORTS.map((m) => <option key={m} value={m}>{m}</option>)}
      </select>
    </>
  );
}

export const SettingsDialog = memo(function SettingsDialog({
  open,
  settings,
  fonts,
  fontSample,
  font,
  onFont,
  autoFonts,
  autoDefaults,
  onChange,
  needKey,
  dirty,
  onSave,
  onDiscard,
  onClose,
}: {
  open: boolean;
  settings: AppSettings;
  fonts: FontChoice[]; //대사 글꼴 선택지 (번역 언어의 폰트 묶음)
  fontSample?: string; //폰트 목록의 견본 글 (번역 언어에 맞춘 것)
  font: FontChoice;
  onFont: (f: FontChoice) => void;
  autoFonts?: FontChoice[]; //효과음 Auto 의 큰 글씨·작은 글씨 폰트 선택지 (번역 언어의 묶음)
  autoDefaults?: { big: string; small: string }; //그 언어의 기본값
  onChange: (s: AppSettings) => void;
  needKey?: boolean; //번역이 API 키 때문에 실패해서 열림 → Models 탭, 키 칸 옆 빛나는 표시와 경고
  dirty: boolean; //저장된 값(settings.json)과 지금 값이 다름
  onSave: () => void; //지금 값을 저장하고 닫는다
  onDiscard: () => void; //저장된 값으로 되돌리고 닫는다
  onClose: () => void;
}) {
  const [tab, setTab] = useState<Tab>("language");
  useEffect(() => { if (open && needKey) setTab("models"); }, [open, needKey]);
  const [codexModels, setCodexModels] = useState<{ id: string; name: string }[]>([]);
  const [perStr, setPerStr] = useState(String(settings.pagesPerCall));   //쪽 수 칸에 치는 중인 글 (지우고 다시 칠 수 있게 따로 둔다)

  //✕·Esc·바깥 클릭으로 나갈 때: 바뀐 게 있으면 저장할지 묻고, 없으면 그냥 닫는다
  const [ask, setAsk] = useState(false);
  useEffect(() => { if (!open) setAsk(false); }, [open]);
  const leave = () => (dirty ? setAsk(true) : onClose());
  const save = () => { if (settings.apiKey) postApiKey(settings.apiKey).catch(() => {}); onSave(); };
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { if (ask) setAsk(false); else leave(); } };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, ask, dirty, onClose]);

  if (!open) return null;
  const set = (patch: Partial<AppSettings>) => onChange({ ...settings, ...patch });
  const t = translator(settings.ui);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30" onMouseDown={leave}>
      <div className="flex h-[30rem] w-[42rem] max-w-[calc(100vw-2rem)] overflow-hidden rounded-2xl border bg-background shadow-2xl" onMouseDown={(e) => e.stopPropagation()}>
        {/* 왼쪽: 영역 탭 */}
        <aside className="flex w-40 shrink-0 flex-col border-r bg-muted/40 p-2">
          <div className="px-2 py-2 text-[11px] font-semibold tracking-wide text-muted-foreground">{t("SETTINGS")}</div>
          {TABS.map((tb) => (
            <button
              key={tb.id}
              className={`rounded-lg px-3 py-2 text-left text-sm transition-colors ${tab === tb.id ? "bg-accent font-medium text-accent-foreground" : "hover:bg-muted"}`}
              onClick={() => setTab(tb.id)}
            >
              {t(tb.label)}
            </button>
          ))}
          <div className="mt-auto px-2 pb-1 text-[10px] text-muted-foreground">{t("Esc to close")}</div>
        </aside>

        {/* 오른쪽: 내용 */}
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex h-11 shrink-0 items-center justify-between border-b px-5">
            <h2 className="text-sm font-semibold">{t(TABS.find((tb) => tb.id === tab)!.label)}</h2>
            <button className="rounded px-1.5 text-muted-foreground hover:bg-muted" onClick={leave} title={t("Close")}>✕</button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-5">
            {tab === "shortcuts" && <ShortcutSettings keys={settings.keys ?? {}} onChange={(keys) => set({ keys })} t={t} />}
            {tab === "language" && (
              <Section title={t("Interface language")} hint={t("Language of this settings window.")}>
                <select className={`${selectCls} w-64`} value={settings.ui} onChange={(e) => set({ ui: e.target.value as UiLang })}>
                  {UI_LANGS.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
                </select>
              </Section>
            )}
            {tab === "language" && (
              <Section title={t("Theme")}>
                <select data-theme className={`${selectCls} w-64`} value={settings.theme} onChange={(e) => set({ theme: e.target.value as AppSettings["theme"] })}>
                  <option value="dark">Black</option>   {/* 이름은 언어와 상관없이 Black · White (사용자가 정함, 12-02) */}
                  <option value="light">White</option>
                </select>
              </Section>
            )}
            {tab === "language" && (
              <Section title={t("Translation direction")}>
                <div className="flex items-end gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="mb-1 text-[11px] font-medium text-muted-foreground">{t("Source")}</p>
                    <select className={`${selectCls} w-full`} value={settings.source} onChange={(e) => set({ source: e.target.value })}>
                      {LANGS.map((l) => <option key={l} value={l}>{langName(settings.ui, l)}</option>)}
                    </select>
                  </div>
                  <button
                    className="h-8 shrink-0 rounded-lg border px-2 text-xs hover:bg-muted"
                    onClick={() => set({ source: settings.target, target: settings.source })}
                    title={t("Swap")}
                  >
                    ⇄
                  </button>
                  <div className="min-w-0 flex-1">
                    <p className="mb-1 text-[11px] font-medium text-muted-foreground">{t("Target")}</p>
                    <select className={`${selectCls} w-full`} value={settings.target} onChange={(e) => set({ target: e.target.value })}>
                      {LANGS.map((l) => <option key={l} value={l}>{langName(settings.ui, l)}</option>)}
                    </select>
                  </div>
                </div>
              </Section>
            )}
            {tab === "language" && (
              <Section title={t("Font")} hint={t("Fonts used to draw the translated text. Dialogue and sound effects are set separately.")}>
                <p className="mb-1 text-[11px] font-medium text-muted-foreground">{t("Dialogue")}</p>
                <FontPicker fonts={fonts} value={font} onChange={onFont} title={t("Choose a font")} sample={fontSample} inline />
              </Section>
            )}

            {tab === "models" && (
              <>
                <Section title={t("Accounts")}>
                  <CliStatus t={t} kind="claude" />
                  <CliStatus t={t} kind="codex" onState={(s) => setCodexModels(s.models)} />
                </Section>
                <Section title={t("OCR model")}>
                  <select className={`${selectCls} w-64`} value={settings.ocr} onChange={(e) => set({ ocr: e.target.value as OcrModel })}>
                    <option value="paddle">PaddleOCR</option>
                    <option value="hayai">HAYAI OCR</option>
                  </select>
                </Section>
                <Section title={t("Thresholds")}>
                  <Row label={t("Text")}><ThInput name="text" value={settings.thresholds.text} onChange={(text) => set({ thresholds: { ...settings.thresholds, text } })} /></Row>
                  <Row label={t("Sound effects")}><ThInput name="sfx" value={settings.thresholds.sfx} onChange={(sfx) => set({ thresholds: { ...settings.thresholds, sfx } })} /></Row>
                </Section>
                <Section title={t("Inpainting model")}>
                  <select data-inpaint-with className={`${selectCls} w-64`} value={settings.inpaintWith} onChange={(e) => set({ inpaintWith: e.target.value as InpaintModel })}>
                    <option value="lama">LaMa</option>
                    <option value="flux">FLUX.3 Klein</option>
                  </select>
                </Section>
                <Section title={t("Sound effect rendering")}>
                  {SIZES.map((z) => {
                    const def = autoDefaults ? (z === "large" ? autoDefaults.big : autoDefaults.small) : "";
                    const name = settings.renderFont[z] || def;
                    return (
                      <PickRow key={z} label={t(SIZE_LABEL[z])}>
                        <select data-render-by={z} className={`${selectCls} w-full`} value={settings.renderBy[z]} onChange={(e) => set({ renderBy: { ...settings.renderBy, [z]: e.target.value as RenderMethod } })}>
                          <option value="font">{t("Font")}</option>
                          <option value="codex">Codex</option>
                        </select>
                        {settings.renderBy[z] === "font" && autoFonts && (
                          <span data-render-font={z} className="min-w-0">
                            <FontPicker fonts={autoFonts} value={autoFonts.find((f) => f.family === name) ?? { family: name }} onChange={(f) => set({ renderFont: { ...settings.renderFont, [z]: f.family === def ? "" : f.family } })} title={t("Choose a font")} sample={fontSample} inline />
                          </span>
                        )}
                        {settings.renderBy[z] === "codex" && <CodexPick name={`render-${z}`} value={settings.renderCodex} onChange={(c) => set({ renderCodex: { ...settings.renderCodex, ...c } })} />}
                      </PickRow>
                    );
                  })}
                  <PickRow label={<span className="inline-flex items-center gap-1">{t("Codex host model")}<Help text={t("The Codex model that takes the drawing request and hands it to the image model (Flare / Sunburst). The image model does the drawing, so this setting matters little. The default is fine.")} /></span>}>
                    <HostPick value={settings.codexHost} onChange={(c) => set({ codexHost: { ...settings.codexHost, ...c } })} />
                  </PickRow>
                </Section>
                <Section title={t("Translation model")}>
                  <Row label={t("Method")}>
                    <select data-via className={`${selectCls} w-64`} value={settings.via} onChange={(e) => set({ via: e.target.value as Via })}>
                      {VIAS.map((v) => <option key={v.id} value={v.id}>{v.label}</option>)}
                    </select>
                  </Row>
                  {settings.via === "claudecode" ? (
                    <>
                      <Row label={t("Model")}>
                        <select data-claudecode-model className={`${selectCls} w-64`} value={settings.claudeCodeModel} onChange={(e) => set({ claudeCodeModel: e.target.value })}>
                          {CLAUDE_CODE_MODELS.map((m) => <option key={m} value={m}>{m}</option>)}
                        </select>
                      </Row>
                      <Row label={t("Effort")}>
                        <select className={`${selectCls} w-64`} value={settings.claudeEffort} onChange={(e) => set({ claudeEffort: e.target.value as Effort })}>
                          {EFFORTS.map((m) => <option key={m} value={m}>{t(m)}</option>)}
                        </select>
                      </Row>
                    </>
                  ) : settings.via === "codex" ? (
                    <>
                      <Row label={t("Model")}>
                        <select data-codex-model className={`${selectCls} w-64`} value={settings.codexModel} onChange={(e) => set({ codexModel: e.target.value })}>
                          <option value="">{t("default")}</option>
                          {[...codexModels, ...(settings.codexModel && !codexModels.some((m) => m.id === settings.codexModel) ? [{ id: settings.codexModel, name: settings.codexModel }] : [])].map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
                        </select>
                      </Row>
                      <Row label={t("Effort")}>
                        <select className={`${selectCls} w-64`} value={settings.codexEffort} onChange={(e) => set({ codexEffort: e.target.value as Effort })}>
                          {EFFORTS.map((m) => <option key={m} value={m}>{t(m)}</option>)}
                        </select>
                      </Row>
                    </>
                  ) : (<>
                  <Row label={t("Provider")}>
                    <select className={`${selectCls} w-64`} value={settings.provider} onChange={(e) => set({ provider: e.target.value as Provider })}>
                      {(Object.keys(PROVIDERS) as Provider[]).map((p) => <option key={p} value={p}>{PROVIDERS[p].label}</option>)}
                    </select>
                  </Row>
                  {settings.provider === "local" ? (
                    <>
                      <Row label={t("Model")}>
                        <select className={`${selectCls} w-64`} value={settings.localModel} onChange={(e) => set({ localModel: e.target.value })}>
                          {LOCAL_MODELS.map((m) => <option key={m.id} value={m.id}>{m.name}{m.size && ` (${m.size})`}</option>)}
                        </select>
                      </Row>
                      <p className="mt-1.5 text-[11px] text-muted-foreground">
                        {t("Runs on this PC's GPU with llama.cpp. The model is downloaded the first time you translate (several GB) and kept in the app folder.")}
                      </p>
                    </>
                  ) : settings.provider === "openai" ? (
                    <>
                      <Row label={t("Base URL")}>
                        <input className={`${selectCls} w-64 min-w-0 font-mono`} placeholder="http://localhost:11434/v1" spellCheck={false} value={settings.openaiUrl} onChange={(e) => set({ openaiUrl: e.target.value.trim() })} />
                      </Row>
                      <Row label={t("Model")}>
                        <input className={`${selectCls} w-64 min-w-0 font-mono`} placeholder="e.g. qwen3:8b" spellCheck={false} value={settings.openaiModel} onChange={(e) => set({ openaiModel: e.target.value.trim() })} />
                      </Row>
                      <p className="mb-1 mt-3 text-[11px] font-medium text-muted-foreground">{t("API key")}</p>
                      <KeyInput t={t} value={settings.openaiKey} placeholder={t("optional")} onChange={(k) => { saveKey("openai", k); set({ openaiKey: k }); }} />
                      <p className="mt-1.5 text-[11px] text-muted-foreground">
                        {t("Any OpenAI-compatible /chat/completions API: a server on this PC (Ollama, LM Studio, llama.cpp) or a cloud API. Leave the key empty if not needed.")}
                      </p>
                    </>
                  ) : (() => {
                    const p = settings.provider;
                    const f = FIELDS[p];
                    return (
                      <>
                        {PROVIDERS[p].url && (
                          <Row label={t("Base URL")}>
                            <input className={`${selectCls} w-64 min-w-0 font-mono opacity-60`} value={PROVIDERS[p].url} readOnly />
                          </Row>
                        )}
                        <Row label={t(p === "gemini" ? "Main model" : "Model")}>
                          <select className={`${selectCls} w-64`} value={settings[f.model]} onChange={(e) => set({ [f.model]: e.target.value })}>
                            {PROVIDERS[p].models.map((m) => <option key={m} value={m}>{m}</option>)}
                          </select>
                        </Row>
                        {p === "gemini" && (
                          <Row label={t("Sub model")}>
                            <select className={`${selectCls} w-64`} value={settings.model2} onChange={(e) => set({ model2: e.target.value })}>
                              {PROVIDERS.gemini.models.map((m) => <option key={m} value={m}>{m}</option>)}
                            </select>
                          </Row>
                        )}
                        {p === "gemini" && (
                          <p className="text-[11px] text-muted-foreground">{t("The main model is tried first on every request. If it fails (limit reached or overloaded), that request uses the sub model.")}</p>
                        )}
                        {p === "claude" && (
                          <>
                            <Row label={t("Effort")}>
                              <select className={`${selectCls} w-64`} value={settings.claudeEffort} onChange={(e) => set({ claudeEffort: e.target.value as Effort })}>
                                {EFFORTS.map((m) => <option key={m} value={m}>{t(m)}</option>)}
                              </select>
                            </Row>
                            <p className="text-[11px] text-muted-foreground">{t("How much the model thinks before answering. Higher is slower and costs more output tokens.")}</p>
                          </>
                        )}
                        <p className="mb-1 mt-3 flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground">
                          {t("API key")}
                          {needKey && !settings[f.key] && <span className="h-2 w-2 animate-pulse rounded-full bg-red-500 shadow-[0_0_6px_2px_rgba(239,68,68,0.7)]" />}
                        </p>
                        <KeyInput t={t} value={settings[f.key]} placeholder={p === "gemini" ? "AIza..." : p === "claude" ? "sk-ant-..." : "sk-..."} onChange={(k) => { saveKey(p, k); set({ [f.key]: k }); }} />
                        {needKey && !settings[f.key] && (
                          <p className="mt-1.5 text-[11px] font-medium text-red-500">{t("{name} API key is required. Enter it above to translate.", { name: PROVIDERS[p].label })}</p>
                        )}
                        <p className="mt-1.5 text-[11px] text-muted-foreground">
                          {t("Stored only in this browser, sent to your local backend.")}{p === "gemini" && t(" Empty = server default key.")}{t(" Get one at ")}
                          <a className="underline" href={PROVIDERS[p].keyUrl} target="_blank" rel="noreferrer">{PROVIDERS[p].keyUrl.replace("https://", "")}</a>
                        </p>
                      </>
                    );
                  })()}
                  </>)}
                  <Row label={t("Pages per API call")}>
                    <input
                      data-pages-per-call
                      className={`${selectCls} w-20 text-right`}
                      type="number"
                      min={1}
                      value={perStr}
                      onChange={(e) => { setPerStr(e.target.value); const n = Number(e.target.value); if (n >= 1) set({ pagesPerCall: Math.round(n) }); }}
                      onBlur={() => setPerStr(String(settings.pagesPerCall))}
                    />
                    <span className="text-muted-foreground">{t("pages")}</span>
                  </Row>
                </Section>
              </>
            )}
          </div>
          <div className="flex h-12 shrink-0 items-center justify-end border-t px-5">
            <Button size="sm" onClick={save}>{t("OK")}</Button>
          </div>
        </div>
      </div>
      {ask && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/40" onMouseDown={(e) => e.stopPropagation()}>
          <div className="w-80 rounded-xl border bg-background p-5 shadow-2xl">
            <p className="text-sm">{t("Save the changed settings?")}</p>
            <div className="mt-4 flex justify-end gap-2">
              <Button size="sm" variant="outline" onClick={onDiscard}>{t("No")}</Button>
              <Button size="sm" onClick={save}>{t("Yes")}</Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
});
