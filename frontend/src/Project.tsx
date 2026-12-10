import { Group, Panel, Separator } from "react-resizable-panels";
import { Button } from "@/components/ui/button";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Text, flipPatch } from "./components/editor/text";
import { AgentPicks, Chat, type ChatTool } from "./components/editor/chat";
import { Guide, HelpButton, ShortcutHelp, type GuideId } from "./components/editor/guide";
import { actionOf, comboOf } from "./components/editor/shortcuts";
import { translator } from "./components/editor/i18n";
import { SettingsDialog, DEFAULT_SETTINGS, PAGES_PER_CALL, loadKey, loadSettings, saveSettings, fetchSaved, postSaved, translateTarget, PROVIDERS, LOCAL_MODELS, CLAUDE_CODE_MODELS, SIZES, sizeClass, type SizeClass, type EraseModel, type CodexSet, type CodexHost, RENDER_EFFORTS, IMAGE_MODELS, IMAGE_QUALITIES, type AppSettings, type SavedSettings } from "./components/editor/settings";
import { SplitButton } from "./components/editor/splitbutton";
import { ProcessDialog, type DetectWhat } from "./components/editor/processdialog";
import { PageList } from "./components/editor/pagelist";
import { RepeatButton } from "./components/editor/repeatbutton";
import { Toasts, describeError, type Toast } from "./components/editor/toast";
import { ensureFont, loadImage, loadMasks, renderPage, renderToPng, parallel, type Frame } from "./components/editor/render";
import { drawSfx, type Look } from "./components/editor/sfx";
import { pickFolder, saveToFolder, pageFileName, downloadZip, type ExportFile, isDesktopApp, pickFolderDesktop, saveToFolderDesktop } from "./components/editor/export";

import { API } from "./api";
import type { ProjectDetail } from "./App";
import { WarpDialog, NO_WARP, cleanWarp, type Warp } from "./components/editor/warpdialog";

type area = [number, number, number, number];

//백엔드 /detect 응답 한 상자. translated 만 프런트가 채운다
export type Content = {
  id: number;
  pos: area; //글자 상자 (OCR·번역·렌더용)
  pos_rot?: number; //탐지 상자를 돌린 각도 (도, 시계 방향 +, 12-03). pos 는 돌리기 전 상자이고 그 가운데를 축으로 돈다. 읽기·지우기·Codex·그리기가 돌린 상자 안만 쓴다
  word: string; //원문
  box_word?: string; //이은 상자에서 이 상자만 따로 읽은 원문 (효과음 늘이기를 이 상자의 글자 수로 잰다)
  translated?: string; //번역문
  page: number;
  mask?: string; //글자 모양 (base64 PNG), 지우기용
  mask_area?: area; //지우기용 넓힌 상자. mask 는 이 크기
  bubble?: area | null; //글자를 담은 말풍선 상자. 렌더 영역
  bubble_area?: area; //글자가 들어간 말풍선 상자 (지우기용, 다른 상자와 같이 써도 있음)
  bubble_mask?: string; //말풍선 실제 모양 (base64 PNG, bubble_area 크기). 지우기 때 이 안을 말풍선 색으로 칠한다
  font_size?: number; //원본 글자 크기(px)
  agent?: boolean; //Agent detect 로 에이전트가 원문을 넣은 안 읽은 상자 (12-02): OCR 하지 않고, 마스크 없이 상자 전체를 지운다
  hold?: boolean; //Agent detect 로 원문·번역만 채우고 아직 안 그린 상자. PROCESS 나 Render 를 누르면 뗀다 (Erase 는 지우기만)
  size0?: number | null; //손잡이를 처음 쓰기 전의 글자 크기 (12-03, null = 자동). Unmove 가 이 값으로 되돌린다
  unerased?: boolean; //읽었지만 아직 안 지운 상자 (12-10): CHAT 이 넣거나 읽은 상자, Agent detect 상자. PROCESS 가 이 상자를 더 지우고, 지우면 뗀다
  wiped?: boolean; //Erase 버튼으로 지운 상자 (12-03). Delete 하면 그 자리를 원본으로 되돌린다 (마스크가 없어도)
  angle?: number; //원본 줄의 기울기(도, 시계 방향 +). 렌더 때 이만큼 돌려서 찍는다
  user?: boolean; //＋ 로 직접 그린 상자. DETECT 를 다시 해도 남는다
  letter?: boolean; //mask 가 글자 모양 그대로다 (효과음, RF-DETR 마스크). 효과음 렌더가 이 마스크로 잰다
  grow?: number; //지울 때 마스크를 넓히는 반경(px, 원). 읽을 때 백엔드가 글자 크기의 비율로 정한다 (대사 40% · 효과음 20%, 12-09)
  wand?: boolean; //mask 를 에이전트가 칠했다 (CHAT 의 paint_mask, 12-09). 다시 읽을 때 이 마스크를 그대로 보낸다 (RF-DETR 마스크로 바꾸지 않게)
  mask_kind?: string; //"text" = 앱이 RF-DETR 대사 후보로 만든 마스크 (Agent detect). 지울 때 40% 넓힌다. 다시 읽을 때 같이 보낸다
  unread?: boolean; //아직 안 읽은 상자에 에이전트가 마스크만 칠해 두었다. PROCESS · Render 는 마스크 없는 상자처럼 읽는다 (읽으면 사라진다)
  group?: number; //사용자가 이은 상자 묶음 번호. 떨어진 글자를 한 단어로 읽고 번역한다
  order?: number; //묶음 안 순서 (1 부터). 이 순서대로 이어 붙여 읽는다
  groupText?: string; //묶음 전체 번역문 (첫 상자에만). 이걸 글자 수대로 나눠 각 상자 translated 에 넣는다
  sfx?: boolean; //탐지가 의성어(효과음)로 분류한 상자
  font?: string; //이 상자만 쓸 폰트(family). 없으면 설정의 폰트
  size?: number; //이 상자만 쓸 글자 크기(px). 없으면 영역에 맞춰 자동
  color?: string; //글자색
  stroke?: string | null; //테두리색 (원본 글자에 테두리가 있을 때)
  color_set?: string; //사용자가 글자 목록에서 고른 글자색. 있으면 잰 색 대신 쓴다
  stroke_set?: string | null; //사용자가 고른 테두리색. null = 테두리 없음(예전 저장분), 없으면 잰 값
  edge_set?: number; //사용자가 정한 테두리 두께(px, 11-29). 0 = 테두리 없음, 없으면 글자 크기의 5.5%
  move?: [number, number]; //화면에서 번역 글자를 끌어 옮긴 양(px). 그릴 때 원래 자리에서 이만큼 옮긴다
  box?: area; //사용자가 손잡이로 정한 글자 자리 (11-28). 있으면 그 자리에 맞춰 줄을 나누고 그린다 (넓히면 한 줄에 더 들어가고 말풍선·원본 자리 밖으로 나간다)
  warp?: Warp; //효과음 뒤틀기·기울기 (11-28, Warp 창)
  rotate_set?: number; //사용자가 회전 손잡이로 돌린 자리 각도(도, 시계 방향 +, 11-29). 없으면 원본 기울기 (대사 angle, 효과음 look.tilt)
  dir?: "h" | "v"; //Direction 으로 정한 쓰는 방향 (11-29). h = 가로쓰기, v = 세로쓰기. 없으면 기본 (대사·알파벳 효과음은 가로, 한중일 효과음은 자리 모양대로)
  chars?: Record<string, CharStyle>; //글자별 서식 (By letter, 11-28). 열쇠 = 번역문 안 글자 자리. ch 가 지금 그 자리 글자와 다르면(번역문을 고침) 안 쓴다
  stroke_width?: number | null; //원본 테두리 굵기(px). 없으면 글자 크기의 1/12 로 그린다
  thick?: number; //원본 획 굵기(px). 번역문 획을 이 굵기에 맞춘다
  look?: Look; //효과음: 원본에서 잰 글자색·회전·늘이기·글자 크기 (백엔드 /sfx_measure). 화면이 이 값으로 그린다 (11-28)
  art?: { png: string; text: string; box: area }; //Codex 가 그린 효과음 (투명 PNG base64, 그때의 번역문, 놓을 자리. 12-02). 번역문이 같을 때만 폰트 대신 이 그림을 그린다
};

//폰트 선택지. regular/bold 는 백엔드 /fontfiles/ 아래 상대 경로 (없으면 시스템 폰트)
export type FontChoice = { family: string; regular?: string | null; bold?: string | null };
const DEFAULT_FONT: FontChoice = { family: "Malgun Gothic" };
const AUTO_SFX_FONT: FontChoice = { family: "Auto" };   //효과음 폰트 Auto: 화면이 글자 크기로 고른다 (withSfxFont. 번역 언어 묶음의 big·small. 한국어는 큰 글씨 Mid Acacia C Bold, 작은 글씨 Nanum Goding)
//번역 언어별 폰트 묶음 (백엔드 /fontsets = fonts/sets.json): languages = 언어 이름 → 묶음, 묶음 = 대사 기본 폰트·효과음 Auto 의 큰 글씨/작은 글씨·견본 글·고를 수 있는 폰트
type FontSets = { languages: Record<string, string>; sets: Record<string, { dialogue: string; big: string; small: string; sample: string; fonts: string[]; upper?: boolean; alphabet?: boolean; skew?: Record<string, number> }> };
const DEFAULT_SFX_FONT = AUTO_SFX_FONT.family;
//저장돼 있던 설정을 지금 버전에 맞춘다: 없는 값은 기본값, 지금 목록에 없는 값(예전 버전)도 기본값으로
const normalizeSettings = (saved: Partial<AppSettings>): AppSettings => {
  const provider = saved.provider && saved.provider in PROVIDERS ? saved.provider : "gemini";
  const localModel = LOCAL_MODELS.some((m) => m.id === saved.localModel) ? saved.localModel! : DEFAULT_SETTINGS.localModel;
  const ocr = saved.ocr === "paddle" ? "paddle" : "hayai";
  const old = saved as { inpaint?: string; sfxBig?: string; sfxSmall?: string };   //예전 설정: 지우기 모델 하나, 효과음 Auto 의 큰·작은 글씨 폰트 → 크기별 값의 처음 값으로
  const oneOf = <T extends string>(v: unknown, list: readonly T[], def: T): T => (list.includes(v as T) ? (v as T) : def);
  const bySize = <T,>(f: (z: SizeClass) => T) => Object.fromEntries(SIZES.map((z) => [z, f(z)])) as Record<SizeClass, T>;
  //지우기 모델 하나 (12-03): 예전의 크기별 값(inpaintBy)이 있으면 작은 글씨 값으로. 예전에 고른 Codex 는 LaMa 로
  const oldBy = (saved as { inpaintBy?: Partial<Record<SizeClass, string>> }).inpaintBy;
  const inpaintWith = oneOf(saved.inpaintWith ?? oldBy?.small ?? old.inpaint, ["lama", "flux"] as const, "lama");
  const brushWith = oneOf(saved.brushWith, ["lama", "flux"] as const, "lama");
  const renderBy = bySize((z) => oneOf(saved.renderBy?.[z], ["font", "codex"] as const, "font"));
  const renderFont = bySize((z) => saved.renderFont?.[z] ?? (z === "large" ? old.sfxBig : old.sfxSmall) ?? "");
  const renderWith = oneOf(saved.renderWith, ["font", "codex"] as const, "font");
  const codexSet = (v?: { image?: unknown; quality?: unknown; note?: unknown }): CodexSet => ({ image: oneOf(v?.image, IMAGE_MODELS.map((m) => m.id), "gpt-image-2.6-flare"), quality: oneOf(v?.quality, IMAGE_QUALITIES, "auto"), note: typeof v?.note === "string" ? v.note : "" });
  const renderCodex = codexSet(saved.renderCodex);
  const codexHost: CodexHost = { model: typeof saved.codexHost?.model === "string" && saved.codexHost.model ? saved.codexHost.model : "gpt-6.2-sol", effort: oneOf(saved.codexHost?.effort, RENDER_EFFORTS, "high") };
  const eraseWith: EraseModel = oneOf(saved.eraseWith, ["lama", "flux"] as const, "flux");   //예전에 고른 Codex 는 FLUX 로
  const th = (v: unknown, base: number) => (Number(v) >= 0.1 && Number(v) <= 0.95 ? Number(v) : base);   //탐지 문턱값 (설정 창 Thresholds, 12-09)
  const thresholds = { text: th(saved.thresholds?.text, DEFAULT_SETTINGS.thresholds.text), sfx: th(saved.thresholds?.sfx, DEFAULT_SETTINGS.thresholds.sfx) };
  const pagesPerCall = Number(saved.pagesPerCall) >= 1 ? Math.round(Number(saved.pagesPerCall)) : PAGES_PER_CALL;   //예전의 "요청 수" 설정은 버리고 기본값으로
  const claudeModel = PROVIDERS.claude.models.includes(saved.claudeModel ?? "") ? saved.claudeModel! : DEFAULT_SETTINGS.claudeModel;
  const via = saved.via === "claudecode" || saved.via === "codex" ? saved.via : "api";
  const claudeCodeModel = CLAUDE_CODE_MODELS.includes(saved.claudeCodeModel ?? "") ? saved.claudeCodeModel! : DEFAULT_SETTINGS.claudeCodeModel;
  const chatModel = oneOf(saved.chatModel, CLAUDE_CODE_MODELS, "sonnet"), chatEffort = oneOf(saved.chatEffort, ["low", "medium", "high"] as const, "low");
  const theme = oneOf(saved.theme, ["light", "dark"] as const, "dark");
  const chatWith = oneOf(saved.chatWith, ["claudecode", "codex"] as const, "claudecode"), chatCodexModel = typeof saved.chatCodexModel === "string" ? saved.chatCodexModel : "";
  const { findWith: _w, findModel: _m, findEffort: _e, inpaintBy: _i, eraseCodex: _ec, agentMask: _am, ...rest } = saved as Partial<AppSettings> & { findWith?: unknown; findModel?: unknown; findEffort?: unknown; inpaintBy?: unknown; eraseCodex?: unknown; agentMask?: unknown };   //없앤 설정(Find missed · Auto detect · 크기별 지우기 모델 · Erase 의 Codex)은 저장 파일에서도 뺀다
  return { ...DEFAULT_SETTINGS, ...rest, theme, chatWith, chatCodexModel, via, provider, localModel, ocr, inpaintWith, brushWith, renderBy, renderFont, pagesPerCall, thresholds, eraseWith, renderWith, renderCodex, codexHost, claudeModel, claudeCodeModel, chatModel, chatEffort };
};

type PageContents = { [page: string]: Content[] };
//글자 하나의 서식 (By letter): 글자색·테두리(null = 없음)·폰트·크기 배율(나머지 글자 대비)·뒤틀기·기울기
export type CharStyle = { ch: string; color_set?: string; stroke_set?: string | null; edge_set?: number; font?: string; scale?: number; warp?: Warp };
export const charOf = (c: Content, i: number): CharStyle | undefined => (c.chars?.[i]?.ch === (c.translated ?? "")[i] ? c.chars?.[i] : undefined);
//Unmove (12-03): 자리·상자·각도를 빼고, 손잡이를 쓰기 전 글자 크기(size0)가 적혀 있으면 그 크기로 되돌린다
export const unmoved = (c?: Content): Partial<Content> => ({ move: undefined, box: undefined, rotate_set: undefined, ...(c && c.size0 !== undefined ? { size: c.size0 ?? undefined, size0: undefined } : {}) });
//응답이 200 이 아니면 본문(백엔드 에러 내용)을 담아 던진다
const okJson = async (r: Response) => {
  if (!r.ok) throw new Error(`${r.status} ${(await r.text()).slice(0, 300)}`);
  return r.json();
};

//extra: 같이 보낼 폼 값 (detect 의 classes 등)
const post_image = async (path: string, page: string, contents?: Content[], extra: Record<string, string> = {}) => {
  const form = new FormData();
  form.append("file", await (await fetch(page)).blob(), "image.png");
  if (contents) form.append("contents", JSON.stringify(contents));
  for (const [k, v] of Object.entries(extra)) form.append(k, v);
  return fetch(`${API}/${path}`, { method: "POST", body: form }).then(okJson);
};

//인페인팅: 결과가 PNG 바이트로 오니 blob URL 로 받는다 (base64 문자열보다 작고 디코드가 없음)
//src: 지울 바탕 이미지 (기본은 원본 페이지)
//model: 지우는 모델 (설정의 Inpainting model. lama 또는 flux)
//tile: 조각의 최대 한 변 (안 주면 모델 기본값)
//지우기·되돌리기에 보내는 상자 값. 마스크가 없는 상자는 백엔드가 user · sfx · agent · word 로 읽기 단계와 같은 마스크를 만든다 (12-09)
const eraseKeys = ({ pos, pos_rot, mask_area, mask, grow, bubble_area, bubble_mask, user, sfx, agent, word }: Partial<Content>) => ({ pos, pos_rot, mask_area, mask, grow, bubble_area, bubble_mask, ...(!mask && { user, sfx, ...(agent && { agent, word }) }) });
const post_inpaint = async (path: string, page: string, contents: Content[], src = page, model = "lama", tile?: number) => {
  const form = new FormData();
  form.append("model", model);
  if (tile) form.append("tile", String(tile));
  form.append("file", await (await fetch(src)).blob(), "image.png");
  //마스크 없는 상자 (PROCESS 전에 Erase 한 상자, 12-09): 백엔드가 원본에서 글자 마스크를 만든다 → 지울 바탕이 원본이 아니면 원본도 같이 보낸다
  if (src !== page && contents.some((c) => !c.mask)) form.append("original", await (await fetch(page)).blob(), "original.png");
  form.append("contents", JSON.stringify(contents.map(eraseKeys)));
  const r = await fetch(`${API}/${path}`, { method: "POST", body: form });
  if (!r.ok) {   //백엔드가 이유(detail)를 보냈으면 그 글만 (12-03, Codex 거절 등)
    const t = await r.text();
    let detail = "";
    try { detail = JSON.parse(t).detail ?? ""; } catch { /* 글이 JSON 이 아님 */ }
    throw new Error(typeof detail === "string" && detail ? detail : `${r.status} ${t.slice(0, 300)}`);
  }
  return URL.createObjectURL(await r.blob());
};
//Codex 로 효과음 그리기 (12-02, Process/codex_image.py): 상자마다 {png, text, box} 또는 {error}
//한 요청에 여러 쪽 (12-03): jobs = [쪽 그림, 그 쪽 상자들, 검열 붓 자리] 들. 돌려주는 것: 쪽마다 {상자 id: Letter} (보낸 순서)
type Letter = { png?: string; text?: string; box?: area; error?: string };
const post_letter = async (jobs: [string, Content[], string | undefined][], codex: CodexSet, host: CodexHost) => {
  const form = new FormData();
  form.append("codex", JSON.stringify({ host: host.model, effort: host.effort, image: codex.image, quality: codex.quality, note: codex.note?.trim() || undefined }));   //맡는 모델 · 생각 수준 · 그림 모델 (12-03, 설정의 효과음 그리기 Codex = Render 톱니바퀴)
  for (const [k, [page, contents, censor]] of jobs.entries()) {
    form.append("file", await (await fetch(page)).blob(), "image.png");
    if (censor) form.append("censor", await (await fetch(censor)).blob(), `${k}.png`);   //검열 붓 자리 (12-03). 파일 이름 = 쪽 순번
    form.append("contents", JSON.stringify(contents.map((c) => ({ id: c.id, pos: c.pos, pos_rot: c.pos_rot, mask_area: c.mask_area, mask: c.mask, grow: c.grow, word: c.word, translated: c.translated, group: c.group, dir: c.dir, rotate: c.rotate_set,
      color: c.color_set || c.look?.color || c.color, stroke: typeof c.stroke_set === "string" ? c.stroke_set : c.stroke ?? undefined }))));
  }
  const r = await fetch(`${API}/codex_letter`, { method: "POST", body: form });
  if (!r.ok) throw new Error(`${r.status} ${(await r.text()).slice(0, 300)}`);
  return (await r.json()) as Record<string, Letter>[];
};
//PROCESS 의 Codex 쪽들을 몇 묶음으로 보낼지: 화면(브라우저)은 같은 서버에 요청을 동시에 6개까지만 보낸다 (12-03). 묶음마다 상자 수가 고르게
const CODEX_REQUESTS = 6;
const splitJobs = <T,>(jobs: [string, T[]][]) => {
  const per = Math.ceil(jobs.reduce((n, [, cs]) => n + cs.length, 0) / CODEX_REQUESTS);
  const out: [string, T[]][][] = [];
  for (const job of jobs) {
    const last = out[out.length - 1];
    if (last && last.reduce((n, [, cs]) => n + cs.length, 0) < per) last.push(job); else out.push([job]);
  }
  return out;
};

//번역 요청 여러 개의 결과를 합친다: 성공한 것만 모으고, 실패가 있으면 첫 에러를 돌려준다
const settle = (res: PromiseSettledResult<Record<string, string>>[]) => {
  const translations: Record<string, string> = {};
  let error: unknown = undefined;
  for (const r of res) {
    if (r.status === "fulfilled") Object.assign(translations, r.value);
    else if (error === undefined) error = r.reason;
  }
  return { translations, error };
};
//이은 상자: 첫 상자의 묶음 번역문을 상자 넓이 비율대로 글자를 나눠 순서대로 각 상자에 넣는다 (같은 크기 2개에 4글자면 2·2, 3:1 이면 3·1)
//only: 이 묶음들만 나눈다 (이번에 번역이 새로 들어온 묶음. 다른 묶음은 상자마다 손으로 고친 번역이 있을 수 있어 건드리지 않는다)
const splitGroups = (contents: Content[], only: Set<number>) => {
  const out = contents.map((c) => ({ ...c }));
  const groups = new Map<number, Content[]>();
  for (const c of out) if (c.group != null && only.has(c.group)) groups.set(c.group, [...(groups.get(c.group) ?? []), c]);
  for (const g of groups.values()) {
    g.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
    const chars = [...(g[0].groupText ?? "").replace(/\s+/g, "")];
    if (g.length < 2 || !chars.length) continue;
    const w = g.map((c) => Math.max(1, (c.pos[2] - c.pos[0]) * (c.pos[3] - c.pos[1])));
    const raw = w.map((x) => (chars.length * x) / w.reduce((a, b) => a + b, 0));
    const n = raw.map(Math.floor);
    //남은 글자는 소수점 아래가 큰 상자부터 하나씩
    [...raw.keys()].sort((a, b) => (raw[b] - n[b]) - (raw[a] - n[a])).slice(0, chars.length - n.reduce((a, b) => a + b, 0)).forEach((i) => n[i]++);
    //글자가 상자 수 이상이면 빈 상자가 없게, 가장 많이 받은 상자에서 하나씩 넘긴다
    while (chars.length >= g.length && n.some((x) => x === 0)) {
      n[n.indexOf(Math.max(...n))]--;
      n[n.indexOf(0)]++;
    }
    let k = 0;
    g.forEach((c, i) => {
      c.translated = chars.slice(k, k + n[i]).join("");
      k += n[i];
    });
  }
  return out;
};
//번역 결과를 상자에 넣는다. 묶음 첫 상자의 번역은 묶음 전체 번역문이라 groupText 로도 둔다
const applyTranslations = (contents: Content[], tr: (c: Content) => string | undefined) => {
  const got = new Set<number>();
  return splitGroups(contents.map((c) => {
    const t = tr(c);
    if (t && c.group != null) got.add(c.group);
    return { ...c, translated: t ?? c.translated, ...(t && c.group != null ? { groupText: t } : {}) };
  }), got);
};
//a 가 b 안에 대부분(60% 넘게) 들어가는가
const inside = (a: area, b: area) => Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1])) > 0.6 * (a[2] - a[0]) * (a[3] - a[1]);
const sfxTargets = (contents: Content[]) => contents.filter((c) => c.sfx && c.translated?.trim());
//대사만 (효과음은 sfx.ts 가 그린다). 겹친 상자는 탐지 때 정리한다 (detect_ocr.rf_clean, 12-09)
const nonSfx = (contents: Content[]) => contents.filter((c) => !c.sfx);
//원본 페이지 + 지운 이미지를 같이 보내고 PNG 를 받는다 (효과음 그리기, 원상복구)
const post_pair = async (path: string, page: string, erased: string, contents: Partial<Content>[]) => {
  const form = new FormData();
  form.append("file", await (await fetch(page)).blob(), "image.png");
  form.append("erased", await (await fetch(erased)).blob(), "erased.png");
  form.append("contents", JSON.stringify(contents));
  const r = await fetch(`${API}/${path}`, { method: "POST", body: form });
  if (!r.ok) throw new Error(`${r.status} ${(await r.text()).slice(0, 300)}`);
  return URL.createObjectURL(await r.blob());
};
//효과음 상자마다 원본에서 잰 값 (글자색·회전·늘이기·글자 크기). 화면이 이 값으로 효과음을 그린다 (sfx.ts, 11-28)
const post_measure = async (page: string, erased: string, contents: Content[]) => {
  const form = new FormData();
  form.append("file", await (await fetch(page)).blob(), "image.png");
  form.append("erased", await (await fetch(erased)).blob(), "erased.png");
  //hold = 아직 안 그릴 상자 (Agent detect 뒤 Render 전) → 재지 않는다
  form.append("contents", JSON.stringify(contents.filter((c) => c.sfx && !c.hold).map(({ id, pos, pos_rot, mask_area, word, box_word, translated, group, letter, mask, font_size, angle, sfx }) => ({ id, pos, pos_rot, mask_area, word, box_word, translated, group, letter, mask: letter ? mask : undefined, font_size, angle, sfx }))));
  const r = await fetch(`${API}/sfx_measure`, { method: "POST", body: form });
  if (!r.ok) throw new Error(`${r.status} ${(await r.text()).slice(0, 300)}`);
  return (await r.json()) as Record<string, Look>;
};
//잴 때의 상자 (이게 바뀌면 다시 잰다)
const lookKey = (c: Content) => `${c.pos.join(",")}|${c.pos_rot ?? 0}|${c.mask_area?.join(",") ?? ""}|${c.mask?.length ?? 0}|${c.group ?? ""}|${c.box_word ?? ""}`;

export function Project({
  project,
  onBack,
}: {
  project: ProjectDetail; //백엔드가 디스크에서 읽어 준 프로젝트 (페이지 URL, 저장된 상자·번역, 지운 이미지)
  onBack: () => void;
}) {
  const name = project.name;
  //페이지 키 = 페이지 이미지 URL. 저장할 때는 파일명(file)으로 바꿔 쓴다
  const pages = useMemo(() => project.pages.map((p) => `${API}${p.url}`), [project]);
  const names = useMemo(() => project.pages.map((p) => p.name), [project]);
  const fileOf = useMemo(() => Object.fromEntries(project.pages.map((p) => [`${API}${p.url}`, p.file])) as Record<string, string>, [project]);
  const [selectedPage, setSelectedPage] = useState<string | null>(pages[0]);
  const [selectedPages, setSelectedPages] = useState<string[]>(pages[0] ? [pages[0]] : []);
  const anchor = useRef<string | null>(pages[0]);
  const targetPages = selectedPages.length ? selectedPages : selectedPage ? [selectedPage] : []; //PROCESS·EXPORT 대상
  //PROCESS 창에서 고른 번역 항목 (DETECT 가 찾을 종류). 기본은 Text 만
  const detectWhat = useRef<DetectWhat>({ text: true, sfx: false });
  const [processDialog, setProcessDialog] = useState<string[] | null>(null); //열려 있으면 처음 체크할 페이지들
  const [gptDialog, setGptDialog] = useState<string[] | null>(null);   //Send GPT 창 (12-04, PROCESS ALL 자리). 처음엔 지금 쪽만 체크
  const scrollRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);   //그림 칸 전체 (스크롤되는 곳 + 그 위에 떠 있는 보기 조절 버튼). 전체 화면은 이것을 띄운다
  const toggleFullscreen = () => {
    if (document.fullscreenElement) document.exitFullscreen();
    else stageRef.current?.requestFullscreen();
  };
  //처음 열 때(또는 페이지 목록이 바뀌었을 때) 현재 페이지가 목록에 없으면 1페이지를 선택
  useEffect(() => {
    if (pages.length && (!selectedPage || !pages.includes(selectedPage))) {
      setSelectedPage(pages[0]);
      setSelectedPages([pages[0]]);
      anchor.current = pages[0];
    }
  }, [pages]);
  const clickPage = useCallback((page: string, ctrl: boolean, shift: boolean) => {
    setSelectedPage(page);
    if (shift && anchor.current) {
      const [a, b] = [pages.indexOf(anchor.current), pages.indexOf(page)].sort((x, y) => x - y);
      setSelectedPages(pages.slice(a, b + 1));
      return;
    }
    anchor.current = page;
    if (ctrl) setSelectedPages((prev) => (prev.includes(page) ? prev.filter((p) => p !== page) : [...prev, page]));
    else setSelectedPages([page]);
  }, [pages]);
  const goPage = useCallback((page: string) => clickPage(page, false, false), [clickPage]); //REPEAT 자동 넘기기용
  const pageIndex = selectedPage ? pages.indexOf(selectedPage) : -1;
  const stepPage = (d: number) => {
    const i = pageIndex + d;
    if (i >= 0 && i < pages.length) goPage(pages[i]);
  };
  const [pageContents, setPageContents] = useState<PageContents>(() => {
    const out: PageContents = {};
    for (const p of project.pages) if (project.contents[p.file]) out[`${API}${p.url}`] = project.contents[p.file];
    return out;
  });
  //고른 글자들(상자 id). 하나만 골랐으면 TEXT 목록에서 그 항목이 펼쳐진다. Ctrl+클릭이나 목록 위의 All / Dialogue / SFX 버튼으로 여러 개를 고른다 (11-27)
  const [selected, setSelected] = useState<number[]>([]);
  //add(Ctrl+클릭): 고른 것에 넣거나 뺀다. 아니면 그것 하나만 고른다 (이미 그것 하나만 골라져 있으면 푼다 = 목록 항목 접기)
  const pick = useCallback((id: number, add: boolean) => setSelected((cur) => (add ? (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]) : cur.length === 1 && cur[0] === id ? [] : [id])), []);
  const [progress, setProgress] = useState(""); //진행 상황 / 에러 (하단 표시)
  const [callBar, setCallBar] = useState<boolean[] | null>(null); //TRANSLATE 중 호출별 도착 여부 (하단 칸 막대). null = 막대 없음
  type View = "original" | "inpainted" | "rendered";
  const [view, setView] = useState<View>("original");
  const [leftOpen, setLeftOpen] = useState(true);   //PAGES 패널 (VS Code 처럼 접으면 가운데가 넓어짐)
  //보기: page = 화면 맞춤(기본, 위쪽 ↔ fit), width = 너비 맞춤(위쪽 ↕ fit), zoom = 보기 조절(그림 칸 오른쪽 아래 버튼의 − · +, Ctrl+휠)로 정한 배율 (12-02)
  type Fit = "page" | "width" | "zoom";
  const [fit, setFit] = useState<Fit>("page");
  const [showOpen, setShowOpen] = useState(false);   //오른쪽 위 눈 버튼을 눌러 상자 · 마스크 버튼을 펼쳤다 (12-09. 저장 안 함)
  const [showKind, setShowKind] = useState({ box: false, mask: false });   //그림 위에 탐지 상자 · 글자 마스크를 보인다. 처음엔 둘 다 꺼짐
  const [zoom, setZoom] = useState(1);        //fit 이 zoom 일 때: 그림 1px 이 화면에서 몇 px 인가
  const [shownScale, setShownScale] = useState(0);   //지금 보이는 배율 (버튼에 % 로 보여 준다)
  const [viewMenu, setViewMenu] = useState(false);
  const zoomAt = useRef<{ fx: number; fy: number; x: number; y: number } | null>(null);   //Ctrl+휠: 마우스 아래의 그림 자리가 그대로 마우스 아래에 있게
  const [fullscreen, setFullscreen] = useState(false);
  const windowFullscreen = useRef(false);
  useEffect(() => {
    const onChange = () => {
      const on = !!document.fullscreenElement;
      setFullscreen(on);
      if (isDesktopApp() && on !== windowFullscreen.current) {
        windowFullscreen.current = on;
        void window.pywebview!.api.fullscreen();
      }
    };
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);
  const [rightOpen, setRightOpen] = useState(true); //TEXT·SETTINGS 패널
  //설정 (⚙ 버튼으로 여는 창): 원본→번역 언어, 인페인팅 모델
  const [settings, setSettings] = useState<AppSettings>(() => {
    const { fontFamily: _f, sfxFontFamily: _s, ...saved } = loadSettings();
    return normalizeSettings({ ...saved, apiKey: loadKey("gemini"), gptKey: loadKey("chatgpt"), claudeKey: loadKey("claude"), openaiKey: loadKey("openai") });
  });
  useEffect(() => { document.documentElement.classList.toggle("dark", settings.theme === "dark"); }, [settings.theme]);   //화면 모드: 블랙 모드면 html 에 dark 를 붙인다 (색은 index.css)
  const target = translateTarget(settings);
  const modelName = target.model || (settings.via === "api" ? settings.provider : settings.via);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [needKey, setNeedKey] = useState(false); //번역이 API 키 때문에 실패함 → 설정 창에서 키 칸을 강조
  const inpaintModel = "inpaint_lama";
  const translate = async (lines: { id: number; word: string }[]) => {
    const r = await fetch(`${API}/translate`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...target.headers },
      body: JSON.stringify({ lines, source: settings.source, target: settings.target, model: target.model, ...(target.model2 ? { model2: target.model2 } : {}), ...(target.baseUrl !== undefined ? { base_url: target.baseUrl } : {}), ...(target.local ? { local: true } : {}), ...(target.provider ? { provider: target.provider, effort: target.effort } : {}) }),
    });
    return await okJson(r);
  };
  //설정 창의 Gemini 모델 목록 (백엔드가 API 에서 받아옴)
  const [inpaintedImgs, setInpaintedImgs] = useState<{ [page: string]: string }>(() => {
    const out: Record<string, string> = {};
    for (const p of project.pages) if (project.erased[p.file]) out[`${API}${p.url}`] = `${API}${project.erased[p.file]}?t=${Date.now()}`;
    return out;
  }); //페이지별로 글자를 지운 이미지 (blob URL 또는 저장된 파일 URL)
  //검열 붓 (12-03): 쪽마다 가린 자리 PNG (검은 칸 = 가림). 에이전트·Codex 에 그림을 보낼 때 이 자리를 칠해서 보내고, 받은 그림에는 원본을 다시 붙인다 (백엔드)
  const [censorImgs, setCensorImgs] = useState<{ [page: string]: string }>(() => {
    const out: Record<string, string> = {};
    for (const p of project.pages) if (project.censor?.[p.file]) out[`${API}${p.url}`] = `${API}${project.censor[p.file]}?t=${Date.now()}`;
    return out;
  });
  //Send GPT (12-04): 쪽 그림을 통째로 GPT(Codex 그림 모델)에 보내 받은 번역된 그림. 지운 그림이 없는 쪽은 Translated 보기·EXPORT 에 이 그림을 그대로 쓴다
  const [gptImgs, setGptImgs] = useState<{ [page: string]: string }>(() => {
    const out: Record<string, string> = {};
    for (const p of project.pages) if (project.gpt?.[p.file]) out[`${API}${p.url}`] = `${API}${project.gpt[p.file]}?t=${Date.now()}`;
    return out;
  });

  //자동 저장 (코하루처럼): 상자·번역이 바뀌면 0.8초 뒤 project.json 에 씀. 첫 렌더는 건너뜀
  const agentBusy = useRef(false);
  const putState = (pc: PageContents) => {
    const contents: Record<string, Content[]> = {};
    for (const [url, c] of Object.entries(pc)) if (fileOf[url]) contents[fileOf[url]] = c;
    return fetch(`${API}/projects/${encodeURIComponent(name)}/state`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ contents }) });
  };
  const firstSave = useRef(true);
  useEffect(() => {
    if (firstSave.current) { firstSave.current = false; return; }
    const id = window.setTimeout(() => {
      if (!agentBusy.current) putState(pageContents).catch(() => {});   //채팅의 Claude Code 가 일하는 동안은 저장하지 않는다 (그쪽이 고친 것을 화면의 옛 값으로 덮어쓰지 않게)
    }, 800);
    return () => window.clearTimeout(id);
  }, [pageContents, fileOf, name]);

  //채팅 (CHAT 칸, 12-01): Claude Code 가 도구로 project.json 을 직접 고친다. 화면은 그동안 자동 저장을 멈추고, 도구가 고칠 때마다 그 쪽을 파일에서 다시 불러온다
  const [rightTab, setRightTab] = useState<"text" | "chat">("text");
  const openChat = useCallback(() => setRightTab("chat"), []);
  //Agent detect (12-02): 고른 상자 옆 버튼 → CHAT 을 열고 에이전트에게 그 상자의 글을 읽어 원문·번역을 채우게 한다
  const [chatAsk, setChatAsk] = useState<{ text: string; key: number; look?: number[] } | null>(null);
  const [agentMenu, setAgentMenu] = useState(false);
  const agentDetect = (page: number, ids: number[]) => {
    setRightOpen(true);
    setRightTab("chat");
    setAgentMenu(false);
    setChatAsk({ key: Date.now(), look: ids, text: `Agent detect: read the lettering in box ${ids.join(", ")} on page ${page} and fill in the source text and the translation.` });
  };
  const latestContents = useRef(pageContents);
  latestContents.current = pageContents;
  const chatStart = async () => {   //보내기 전: 화면의 값을 파일에 써 두고 자동 저장을 멈춘다
    agentBusy.current = true;
    await putState(latestContents.current).catch(() => {});
  };
  //파일에서 다시 불러온다. page(1부터)를 주면 그 쪽만, 안 주면 모든 쪽의 상자. pictures = 지운 그림도 새로 받을 쪽들
  const reloadPages = async (page: number | undefined, pictures: number[]) => {
    const d: ProjectDetail = await fetch(`${API}/projects/${encodeURIComponent(name)}`).then(okJson);
    const urls = page ? pages.slice(page - 1, page) : pages;
    setPageContents((prev) => {
      const next = { ...prev };
      for (const u of urls) { const c = d.contents[fileOf[u]]; if (c) next[u] = c; else delete next[u]; }
      return next;
    });
    if (pictures.length) setInpaintedImgs((prev) => {
      const next = { ...prev };
      for (const u of pictures.map((p) => pages[p - 1]).filter(Boolean)) {
        if (prev[u]?.startsWith("blob:")) URL.revokeObjectURL(prev[u]);
        const e = d.erased[fileOf[u]];
        if (e) next[u] = `${API}${e}?t=${Date.now()}`; else delete next[u];
      }
      return next;
    });
    if (pictures.length) setGptImgs((prev) => {   //CHAT 의 reset_page 가 GPT 그림도 버린다 (12-04)
      const next = { ...prev };
      for (const u of pictures.map((p) => pages[p - 1]).filter(Boolean)) { const g = d.gpt?.[fileOf[u]]; if (g) next[u] = `${API}${g}?t=${Date.now()}`; else delete next[u]; }
      return next;
    });
  };
  const chatTool = (ev: ChatTool) => reloadPages(ev.page, ev.picture && ev.page ? [ev.page] : []).catch(() => {});
  const chatEnd = async (pictures: number[]) => {   //끝: 한 번 더 전부 맞추고 자동 저장을 다시 켠다
    try { await reloadPages(undefined, pictures); } finally { agentBusy.current = false; }
  };

  //지운 그림 저장/삭제 (PNG 파일로). 저장 못 해도 화면에는 지장 없다
  const erasedUrl = (page: string) => fileOf[page] && `${API}/projects/${encodeURIComponent(name)}/erased/${encodeURIComponent(fileOf[page])}`;
  //저장 중인 것이 있으면 지우기는 그 뒤에 (12-03: 마지막 상자를 Delete 하면 되돌린 그림 저장 직후에 지운 그림을 버린다)
  const erasedIO = useRef<{ [page: string]: Promise<unknown> }>({});
  const saveErased = async (page: string, url: string) => {
    const at = erasedUrl(page);
    if (at) await (erasedIO.current[page] = (async () => fetch(at, { method: "PUT", body: await (await fetch(url)).blob(), headers: { "Content-Type": "image/png" } }))().catch(() => {}));
  };
  const deleteErased = (page: string) => {
    const at = erasedUrl(page);
    if (at) erasedIO.current[page] = (erasedIO.current[page] ?? Promise.resolve()).then(() => fetch(at, { method: "DELETE" })).catch(() => {});
  };

  //렌더 폰트. 기본은 시스템 Malgun Gothic, 나머지는 백엔드(/fonts)가 주는 koharu 내장 폰트
  const [font, set_font] = useState<FontChoice>(() => { const f = loadSettings().fontFamily; return f ? { family: f } : DEFAULT_FONT; });   //저장해 둔 이름으로 시작하고, 글꼴 목록이 오면 파일 경로까지 채운다
  const [sfxFont, setSfxFont] = useState<FontChoice>(() => ({ family: loadSettings().sfxFontFamily ?? DEFAULT_SFX_FONT }));   //이름만. 폰트 파일은 그릴 때 받는다 (ensureBoxFonts)
  const [allFont, setAllFont] = useState<FontChoice[]>([]);
  const fontChoices = useMemo(() => [DEFAULT_FONT, ...allFont], [allFont]);   //모든 언어의 폰트 (상자에 적힌 폰트 이름 → 파일)
  //설정·TEXT 목록에서 고를 수 있는 폰트는 번역 언어의 묶음만 (11-27). 묶음이 없는 언어는 한국어 묶음
  const [fontSets, setFontSets] = useState<FontSets | null>(null);
  const langSet = fontSets?.sets[fontSets.languages[settings.target] ?? "ko"];
  const langFonts = useMemo(() => (langSet ? langSet.fonts.flatMap((n) => allFont.filter((f) => f.family === n)) : allFont), [langSet, allFont]);
  const langDefault = useMemo<FontChoice>(() => (langSet ? langFonts.find((f) => f.family === langSet.dialogue) ?? { family: langSet.dialogue } : DEFAULT_FONT), [langSet, langFonts]);   //그 언어의 대사 기본 폰트 (한국어는 시스템 Malgun Gothic)
  const langFontChoices = useMemo(() => (langFonts.includes(langDefault) ? langFonts : [langDefault, ...langFonts]), [langFonts, langDefault]);
  //효과음 폰트 (상자에 폰트가 없을 때): 설정의 효과음 폰트. Auto 면 글자 크기(look.cap) ÷ 페이지 폭으로 대·중·소를 나눠 (sizeClass) 설정의 그 크기 폰트. 비어 있으면 언어 기본값 (대 = 큰 글씨, 중·소 = 작은 글씨)
  //크기를 모르는 옛 상자는 한국어 Jua, 다른 언어는 작은 글씨 폰트 (Jua 에는 그 언어 글자가 없다)
  const withSfxFont = (cs: Content[], pageW: number) => {
    const fontOf = (z: SizeClass) => settings.renderFont[z] || (z === "large" ? langSet?.big : langSet?.small);
    const big = fontOf("large"), small = fontOf("small");
    const base = (fontSets?.languages[settings.target] ?? "ko") === "ko" ? "Jua" : small ?? "Jua";
    const pick = (c: Content) => {
      const size = c.look?.cap ?? c.font_size;
      return size && pageW && big && small ? fontOf(sizeClass(size, pageW)) ?? small : base;
    };
    return cs.map((c) => (c.sfx && !c.font ? { ...c, font: pick(c) } : c));
  };
  const sfxOpts = { alphabet: langSet?.alphabet, skew: langSet?.skew };
  //묶음에 upper 가 있으면(알파벳·키릴 문자) 대사를 대문자로 그린다. 실제 번역판 만화가 그렇게 찍는다. 저장된 번역문은 그대로 두고 그릴 때만 바꾼다 (효과음은 백엔드가 대문자로)
  const upper = !!langSet?.upper;
  const shout = (cs: Content[]) => (upper ? cs.map((c) => (c.translated ? { ...c, translated: c.translated.toLocaleUpperCase() } : c)) : cs);
  useEffect(() => {   // 번역 언어를 바꿔 지금 폰트가 그 언어 묶음에 없으면: 대사는 그 언어의 기본 폰트, 효과음은 Auto
    if (!langSet || !allFont.length) return;
    if (!langFontChoices.some((f) => f.family === font.family)) set_font(langDefault);
    if (sfxFont.family !== AUTO_SFX_FONT.family && !langFonts.some((f) => f.family === sfxFont.family)) setSfxFont(AUTO_SFX_FONT);
    const gone = (n: string) => !!n && !langFonts.some((f) => f.family === n);   //Auto 의 큰 글씨·작은 글씨로 고른 폰트가 새 언어 묶음에 없으면 언어 기본값으로
    if (SIZES.some((z) => gone(settings.renderFont[z]))) setSettings((s) => ({ ...s, renderFont: { large: gone(s.renderFont.large) ? "" : s.renderFont.large, small: gone(s.renderFont.small) ? "" : s.renderFont.small } }));
  }, [langSet, allFont, langFontChoices, font.family, sfxFont.family]);
  //설정·글꼴을 바꿀 때마다 localStorage 에. 글꼴 목록이 오면 저장해 둔 글꼴을 다시 고른다
  useEffect(() => saveSettings(settings, font.family, sfxFont.family), [settings, font.family, sfxFont.family]);
  useEffect(() => {   // 이름만 아는 글꼴(저장돼 있던 것)은 글꼴 목록이 오면 파일 경로까지 채운다
    const f = fontChoices.find((c) => c.family === font.family);
    if (f && f.regular && !font.regular) set_font(f);
  }, [fontChoices, font]);
  //설정 파일(앱 폴더 settings.json, 백엔드 /settings): 앱이 뜨면 읽어서 채우고, 설정 창의 저장 버튼이 쓴다. 앱 주소가 바뀌어도 남는다
  //savedText = 파일에 있는 값. 지금 값과 다르면 설정 창이 나갈 때 저장할지 묻는다
  const [savedText, setSavedText] = useState<string | null>(null);
  const nowSaved = (): SavedSettings => ({ ...settings, fontFamily: font.family, sfxFontFamily: sfxFont.family });
  const settingsDirty = savedText !== null && JSON.stringify(nowSaved()) !== savedText;
  const applySaved = ({ fontFamily, sfxFontFamily, ...s }: SavedSettings) => {
    setSettings(s);
    set_font({ family: fontFamily });
    setSfxFont({ family: sfxFontFamily });
  };

  //백엔드가 뜰 때까지 2초마다 확인하며 안내 문구를 띄운다
  const [backendUp, setBackendUp] = useState(false);
  useEffect(() => {
    let timer: number | undefined;
    const check = async () => {
      try {
        await fetch(`${API}/setup/status`).then(okJson);
        setBackendUp(true);
        setProgress((p) => (p.startsWith("Starting backend") ? "" : p));
      } catch {
        setProgress("Starting backend...");
        timer = window.setTimeout(check, 2000);
      }
    };
    check();
    return () => window.clearTimeout(timer);
  }, []);

  //처음 PROCESS 할 때 백엔드가 AI 패키지·모델을 받는다. 끝날 때까지 준비 창을 띄운다
  type SetupState = { state: string; text: string; pct: number | null };
  const [setup, setSetup] = useState<SetupState | null>(null);
  //base: "setup" = AI 모델, "flux" = 지우기 모델이 FLUX 일 때 실행 프로그램과 모델 (처음 한 번)
  const prepare = (base: string, label: string) => async () => {
    let s: SetupState = await fetch(`${API}/${base}/prepare`, { method: "POST" }).then(okJson);
    while (s.state !== "ready") {
      setSetup(s);
      if (s.state === "error") throw new Error(`${label} setup: ${s.text}`);
      await new Promise((r) => setTimeout(r, 1000));
      s = await fetch(`${API}/${base}/status`).then(okJson);
    }
    setSetup(null);
  };
  const prepareModels = prepare("setup", "Model");
  const prepareFlux = prepare("flux", "FLUX");

  useEffect(() => {
    if (!backendUp) return;
    fetchSaved().then(({ fontFamily, sfxFontFamily, ...rest }) => {
      if (Object.keys(rest).length) {
        const full: SavedSettings = { ...normalizeSettings(rest), fontFamily: fontFamily ?? DEFAULT_FONT.family, sfxFontFamily: sfxFontFamily ?? DEFAULT_SFX_FONT };
        applySaved(full);
        setSavedText(JSON.stringify(full));
      } else {   // 파일이 아직 없다 (처음 켬, 예전 버전에서 올라옴): 지금 값을 파일로 옮긴다
        const now = nowSaved();
        postSaved(now).then(() => setSavedText(JSON.stringify(now))).catch(() => {});
      }
    }).catch(() => {});
  }, [backendUp]);

  useEffect(() => {
    if (!backendUp) return;
    fetch(`${API}/fonts`)
      .then((r) => r.json())
      .then(setAllFont)
      .catch(() => {
        setAllFont([]);
      });
    fetch(`${API}/fontsets`).then((r) => r.json()).then(setFontSets).catch(() => {});
  }, [backendUp]);

//DETECT: 상자만 찾는다 (OCR 없음). ＋ 로 그린 상자는 지우지 않고 뒤에 붙인다
const handle_detect = async (page=selectedPage!)=>{
  setInpaintedImgs((prev)=>{
      const tmp = {...prev};
      if (tmp[page]?.startsWith("blob:")) URL.revokeObjectURL(tmp[page]); //이전 결과 메모리 해제
      delete tmp[page]
      return tmp;
  })
  deleteErased(page);
  setView("original");

  const w = detectWhat.current;
  const classes = [w.text && "text", w.sfx && "onomatopoeia"].filter(Boolean).join(",") || "text";
  const found:Content[] = await post_image("detect",page,undefined,{ classes, th: `${settings.thresholds.text},${settings.thresholds.sfx}` });
  const mine = (pageContents[page] ?? []).filter((c) => c.user);
  //사용자가 그린 상자가 이긴다: 같은 종류(대사/효과음)의 사용자 상자 안에 대부분 들어가는 탐지 상자는 버린다
  //(종류가 다르면 남긴다. 큰 효과음 상자 안의 말풍선 대사 등)
  const detected = found.filter((d) => !mine.some((u) => !!u.sfx === !!d.sfx && inside(d.pos, u.pos))).map((d, i) => ({ ...d, id: i }));
  const users = mine.map((c, i) => (c.agent ? { ...c, id: detected.length + i } : { ...c, id: detected.length + i, word: "", translated: undefined }));   //Agent detect 한 상자는 원문·번역을 남긴다
  const contents = [...detected, ...users];
  setPageContents((prev)=>({...prev,[page]:contents}))
  return contents
}

//OCR: 페이지의 상자 전부(탐지 + ＋)를 읽는다. 원문·지우기 마스크·글자 크기·색·기울기가 채워진다
//boxes 만 읽어서 돌려준다 (화면에는 안 넣음). 손으로 정한 서식(글자색·테두리·폰트·크기)은 다시 읽어도 남긴다 (11-27)
//Agent detect 한 상자 (12-03): OCR 은 안 하고(에이전트가 읽은 원문을 보낸다) 마스크(RF-DETR)·색·크기만 다른 상자처럼 잰다. 번역은 그대로 둔다
const read_boxes = async (page: string, all: Content[]) => {
  const agent = new Map(all.filter((c) => c.agent && c.word).map((c) => [c.id, c]));
  const res = await read_ocr(page, all);
  return res.map((c) => { const a = agent.get(c.id); return a ? { ...c, word: a.word, translated: a.translated, agent: true, ...(a.hold && { hold: true }) } : c; });
};
const read_ocr = async (page: string, boxes: Content[]) => {
  const res: Content[] = await post_image("ocr", page, boxes.map(({ id, pos, pos_rot, bubble, bubble_area, bubble_mask, user, sfx, group, order, agent, word, wand, mask, mask_area, mask_kind }) => ({ id, pos, pos_rot, bubble, bubble_area, bubble_mask, user, sfx, group, order, ...(agent && { agent, word }), ...(wand && mask && { wand, mask, mask_area, mask_kind }) })) as Content[], { ocr: settings.ocr, th: `${settings.thresholds.text},${settings.thresholds.sfx}` });
  const style = new Map(boxes.map(({ id, color_set, stroke_set, edge_set, font, size, move }) => [id, { ...(color_set !== undefined && { color_set }), ...(stroke_set !== undefined && { stroke_set }), ...(edge_set !== undefined && { edge_set }), ...(font !== undefined && { font }), ...(size !== undefined && { size }), ...(move !== undefined && { move }) }]));
  return res.map((c) => ({ ...c, ...style.get(c.id) }));
};
const handle_ocr = async (page: string, contents: Content[] = pageContents[page] ?? []) => {
  if (!contents.length) return contents;
  const res = await read_boxes(page, contents);
  setPageContents((prev) => ({ ...prev, [page]: res }));
  return res;
}

//호출이 하나 올 때마다 TRANSLATE k/n 과 하단 막대의 그 칸을 갱신. DETECT 안 한 페이지는 건너뜀
//PaddleOCR-VL 이면 detect 전에 백엔드가 모델을 받고 띄울 때까지 기다린다 (처음 한 번만 오래 걸림)
const prepareOcr = async () => {
    if (settings.ocr !== "paddle") return;
    let s: { state: string; text: string; done: number; total: number } = await fetch(`${API}/paddle_ocr/prepare`, { method: "POST" }).then(okJson);
    while (s.state !== "ready") {
      if (s.state === "error") throw new Error(`OCR model: ${s.text}`);
      setProgress(s.state === "downloading"
        ? `Downloading ${s.text} ${s.total ? Math.floor((s.done * 100) / s.total) : 0}% (first time only)`
        : "Loading PaddleOCR-VL...");
      await new Promise((r) => setTimeout(r, 1000));
      s = await fetch(`${API}/paddle_ocr/status`).then(okJson);
    }
};

//Local 번역이면 번역 전에 백엔드가 llama.cpp·모델을 받고 띄울 때까지 기다린다 (처음 한 번만 오래 걸림)
const prepareLocal = async () => {
    if (!target.local) return;
    const post = { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ model: target.model }) };
    let s: { state: string; text: string; done: number; total: number } = await fetch(`${API}/local_llm/prepare`, post).then(okJson);
    while (s.state !== "ready") {
      if (s.state === "error") throw new Error(`Local model: ${s.text}`);
      setProgress(s.state === "downloading"
        ? `Downloading ${s.text} ${s.total ? Math.floor((s.done * 100) / s.total) : 0}% (first time only)`
        : `Loading local model ${s.text}...`);
      await new Promise((r) => setTimeout(r, 1000));
      s = await fetch(`${API}/local_llm/status`).then(okJson);
    }
};

const handle_translate_pages = async (targets: string[]) => {
    const gid = (pageIndex: number, id: number) => pageIndex * 10000 + id;
    await prepareLocal();
    const detected = targets.filter((page) => pageContents[page]);
    const lines = detected.flatMap((page, pi) => pageContents[page].filter((c) => c.word).map((c) => ({ id: gid(pi, c.id), word: c.word })));

    const wanted = Math.ceil(detected.length / Math.max(1, settings.pagesPerCall));   //요청 한 번에 설정의 쪽 수만큼
    const calls = Math.max(1, Math.min(wanted, lines.length));
    const size = Math.ceil(lines.length / calls);
    const parts = Array.from({ length: calls }, (_, k) => lines.slice(k * size, (k + 1) * size)).filter((p) => p.length);

    let arrived = 0;
    setCallBar(parts.map(() => false));
    setProgress(`Translating 0/${parts.length} (${modelName})...`);
    //요청 하나가 실패해도 성공한 요청의 번역은 넣고, 에러는 그 뒤에 알린다
    let merged: { translations: Record<string, string>; error: unknown };
    try {
      merged = settle(await Promise.allSettled(parts.map((part, k) => translate(part).then((r) => {
        arrived++;
        setCallBar((bar) => bar && bar.map((v, j) => v || j === k));
        setProgress(`Translating ${arrived}/${parts.length} (${modelName})...`);
        return r;
      }))));
    } finally {
      setCallBar(null);
    }

    const done: PageContents = {};
    for (const [pi, page] of detected.entries()) {
      done[page] = applyTranslations(pageContents[page], (c) => merged.translations[gid(pi, c.id)]);
    }
    setPageContents((prev) => ({ ...prev, ...done }));
    for (const page of detected) await ensureLooks(page, done[page]);
    if (merged.error) throw merged.error;
}
//설정의 효과음 그리기가 Codex 인 효과음인가 (12-02). 지우기 전·후에 같은 답이 나오게 OCR 이 잰 글자 크기를 먼저 본다 (look 은 지운 뒤에 잰다)
const codexDraws = (c: Content, pageW: number) => !!c.sfx && settings.renderBy[sizeClass(c.font_size ?? c.look?.cap, pageW)] === "codex";
const handle_inpaint=async(inpaint_model:string=inpaintModel,page=selectedPage!, target?:Content[], base?:string, model: "lama" | "flux" = settings.inpaintWith)=>{
    const contents = target ?? pageContents[page];
    if (!contents || !contents.length)return;
    await prepareModels();
    //설정에서 고른 지우기 모델 하나로 지운다 (12-03, 크기별로 나누던 것을 합침). model = 지우기 붓은 붓 옆에서 고른 모델
    //효과음 그리기가 Codex 인 효과음은 지우지 않는다 (12-02: Codex 가 원본 상자를 받아 지우기·그리기를 한 번에 한다)
    const pageW = (await loadImage(page)).naturalWidth;
    const groups: { lama: Content[]; flux: Content[] } = { lama: [], flux: [] };
    for (const c of contents) {
      if (codexDraws(c, pageW)) continue;
      groups[model].push(c);
    }
    let image = base;
    if (groups.lama.length) image = await post_inpaint(inpaint_model, page, groups.lama, image, "lama");
    if (groups.flux.length) {
      await prepareFlux();
      const first = image;
      image = await post_inpaint(inpaint_model, page, groups.flux, first, "flux");
      if (first && first !== base && first.startsWith("blob:")) URL.revokeObjectURL(first);
    }
    if (!image) return;
    setErased(page, image);
    return image;
}
//지운 이미지를 바꾸고 저장한다 (저장은 기다리지 않음)
const setErased = (page: string, image: string) => {
    setInpaintedImgs((prev)=>{
        if (prev[page]?.startsWith("blob:")) URL.revokeObjectURL(prev[page]);
        return {...prev, [page]:image};
    })
    void saveErased(page, image);
}
  //효과음 상자의 잰 값(look)이 없거나 잴 때와 상자가 달라졌으면 백엔드에 잰다 (지운 그림이 있어야 한다). 같은 쪽을 동시에 두 번 재지 않는다
  //돌려주는 것: 잰 값을 넣은 상자들 (잴 것이 없으면 받은 그대로)
  const measuring = useRef<{ [page: string]: Promise<Content[] | undefined> }>({});
  const ensureLooks = async (page: string, contents = pageContents[page], erased = inpaintedImgs[page]): Promise<Content[] | undefined> => {
    if (!contents || !erased || !contents.some((c) => c.sfx && !c.hold && c.translated?.trim() && c.look?.k !== lookKey(c))) return contents;
    return (measuring.current[page] ??= (async () => {
      try {
        await prepareModels();
        const looks = await post_measure(page, erased, contents);
        const keys = new Map(contents.map((c) => [c.id, lookKey(c)]));
        const put = (c: Content) => (looks[c.id] && keys.get(c.id) === lookKey(c) ? { ...c, look: { ...looks[c.id], k: lookKey(c) } } : c);
        setPageContents((prev) => ({ ...prev, [page]: (prev[page] ?? []).map(put) }));
        return contents.map(put);
      } catch (e) {
        setProgress(`Measure error: ${(e as Error).message}`);
        return contents;
      } finally { delete measuring.current[page]; }
    })());
  };
  const handle_all = async (targets:string[]=pages)=>{
    const gid = (pageIndex:number, id:number)=> pageIndex*10000+id;
    await prepareModels();
    await prepareOcr();
    await prepareLocal();
    const per = Math.max(1, settings.pagesPerCall);   //번역 요청 한 번에 보내는 쪽 수 (설정, 기본 30)

    const detected:PageContents={};
    const requests:Promise<Record<string,string>>[] = [];
    let start = 0; //아직 번역 요청 안 보낸 첫 페이지
    const send = (end:number) => {
        const lines = targets.slice(start, end).flatMap((page, k) => detected[page].filter((c) => c.word && !c.translated).map((c) => ({ id: gid(start + k, c.id), word: c.word })));
        start = end;
        if (!lines.length) return;
        const req = translate(lines);
        req.catch(()=>{});
        requests.push(req);
    };
    const reused = new Set<string>();
    const added: PageContents = {};   //전에 처리한 쪽에서 이번에 새로 읽은 상자 (그 상자만 더 지운다)
    const erasedNow: { [page: string]: string | undefined } = {};   //이번에 새로 만든 지운 그림. inpaintedImgs 는 이 함수가 시작할 때 값이라 그 뒤 바뀐 것을 모른다
    for (const [page_num ,page ] of targets.entries()){
        const prev = pageContents[page];
        const sameKind = !detectWhat.current.sfx || !!prev?.some((c) => c.sfx);   //효과음을 켰는데 전에 효과음 없이 찾았으면 새로 찾는다
        const regroup = new Set((prev ?? []).filter((c) => (!c.mask || c.unread) && c.group != null).map((c) => c.group));
        const unread = (prev ?? []).filter((c) => !c.mask || c.unread || (c.group != null && regroup.has(c.group)));   //아직 안 읽은 상자 (새로 그렸거나 잇기를 바꾼 것). 묶음은 통째로
        //전에 찾은 상자를 다시 쓴다
        if (prev?.length && !unread.length && sameKind) {
            detected[page] = prev;
            reused.add(page);
        } else if (prev && unread.length < prev.length && sameKind && inpaintedImgs[page]) {
            //전에 처리한 쪽에 안 읽은 상자가 있다 → 그 상자만 읽고, 지운 그림 위에 그 자리만 더 지우고, 그 상자만 번역한다 (11-27. 전에는 쪽 전체를 처음부터 다시 했고 다른 상자의 색·크기가 사라졌다)
            setProgress(`Reading ${page_num+1}/${targets.length}...`);
            const old = new Map(prev.filter((c) => !unread.includes(c) && c.word && c.translated).map((c) => [c.word, c.groupText ?? c.translated]));   //원문이 같으면 전 번역을 옮겨서 다시 번역하지 않는다
            const read = applyTranslations(await read_boxes(page, unread), (c) => old.get(c.word));
            //사용자가 그린 상자가 이긴다: 새로 그린 상자 안에 대부분 들어가는 같은 종류의 탐지 상자는 뺀다 (handle_detect 와 같은 규칙)
            const mine = read.filter((c) => c.user);
            const kept = prev.filter((c) => unread.includes(c) || c.user || !mine.some((u) => !!u.sfx === !!c.sfx && inside(c.pos, u.pos)));
            detected[page] = kept.flatMap((c) => (unread.includes(c) ? read.filter((r) => r.id === c.id) : [c]));
            added[page] = read;
            setPageContents((p) => ({ ...p, [page]: detected[page] }));
        } else {
            setProgress(`Detecting ${page_num+1}/${targets.length}...`);
            const old = new Map((prev ?? []).filter((c) => c.word && c.translated).map((c) => [c.word, c.groupText ?? c.translated]));   //원문이 같으면 전 번역을 옮겨서 다시 번역하지 않는다
            const found = await handle_detect(page);
            const read = await handle_ocr(page, found);
            detected[page] = applyTranslations(read, (c) => (c.translated ? undefined : old.get(c.word)));
        }
        if (page_num + 1 - start >= per || page_num + 1 === targets.length) send(page_num + 1);
    }
    const translating = Promise.allSettled(requests).then(settle);   //하나가 실패해도 나머지 번역은 살린다

    for (const [i, page] of targets.entries()) {
      const left = detected[page].filter((c) => c.unerased && !added[page]?.some((a) => a.id === c.id));   //읽었지만 아직 안 지운 상자 (CHAT 이 읽은 상자, 12-10)
      if (reused.has(page) && inpaintedImgs[page] && !left.length) continue;
      setProgress(`Inpainting ${i + 1}/${targets.length}...`);
      const more = added[page] || (reused.has(page) && inpaintedImgs[page]);   //지운 그림 위에 몇 상자만 더 지우는 쪽
      erasedNow[page] = more ? await handle_inpaint(inpaintModel, page, [...(added[page] ?? []), ...left], inpaintedImgs[page]) : await handle_inpaint(inpaintModel, page, detected[page]);
    }

    setProgress("Waiting for translation...");
    const { translations, error } = await translating;
    const done: PageContents = {};
    for (const [pi, page] of targets.entries()) {
      done[page] = applyTranslations(detected[page], (c) => translations[gid(pi, c.id)]).map(({ hold, unerased, ...c }) => c);   //Agent detect 상자도 이제 그린다 (hold 뗌). 지웠으니 unerased 도 뗀다
    }
    //설정의 효과음 그리기에서 Codex 를 고른 크기의 효과음은 Codex 가 원본 상자에서 지우기·그리기를 한 번에 한다 (12-02). 같은 번역문으로 이미 그린 것은 다시 안 그린다
    //모든 쪽을 한꺼번에 보낸다: 상자 수가 고르게 6묶음 이하로 묶어 (요청 6개). 동시에 도는 수는 백엔드가 32개로 막는다
    //Codex 가 그릴 상자는 그림이 올 때까지 안 그린다 (hold, 12-03: 전에는 그동안 폰트 글자가 보였다가 Codex 그림으로 바뀌었다). 그림이 오면 codexLetter 가 뗀다
    const codexJobs: [string, Content[]][] = [];
    for (const page of targets) {
      const pageW = (await loadImage(page)).naturalWidth;
      const want = new Set(sfxTargets(done[page]).filter((c) => codexDraws(c, pageW) && c.art?.text !== c.translated).map((c) => c.id));
      if (!want.size) continue;
      done[page] = done[page].map((c) => (want.has(c.id) ? { ...c, hold: true } : c));
      codexJobs.push([page, done[page].filter((c) => want.has(c.id))]);
    }
    setPageContents((prev) => ({ ...prev, ...done }));
    for (const [i, page] of targets.entries()) {
      if (!sfxTargets(done[page]).length) continue;
      setProgress(`Rendering ${i + 1}/${targets.length}...`);
      await ensureLooks(page, done[page], erasedNow[page] ?? inpaintedImgs[page]);
    }
    let codexFailed = 0;
    if (codexJobs.length) {
      const total = codexJobs.reduce((n, [, cs]) => n + cs.length, 0);
      setProgress(`Rendering ${total} sound effects with Codex...`);
      const drawn = await Promise.all(splitJobs(codexJobs).map((jobs) => codexLetter(jobs).catch(() => { unhold(jobs); return 0; })));
      codexFailed = total - drawn.reduce((a, b) => a + b, 0);
    }
    setView("rendered");
    if (error) throw error;
    setProgress(`Done · ${targets.length} pages${codexFailed ? ` · Codex failed ${codexFailed} (see app log)` : ""}`);

    
}
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [imgSize, setImgSize] = useState<[number, number]>([0, 0]);
  const removeBox = useCallback((id: number) => {
    const page = selectedPage;
    if (!page) return;
    setPageContents((prev) => ({ ...prev, [page]: ungroup(prev[page] ?? [], id, true).filter((c) => c.id !== id) }));
  }, [selectedPage]);
  //도구 (12-02, 그림 칸 왼쪽의 세로 줄. 예전에는 위쪽 ＋ 버튼을 눌러야 나왔다): 고르기(기본) · 손바닥 · 영역 추가 · 휴지통 · 잇기 · 지우기 붓
  //  addingBox = 영역 도구(추가·휴지통·잇기·붓) 중 하나를 쓰는 중, hand = 손바닥 도구(끌어서 그림을 옮긴다). 둘 다 아니면 고르기
  const [hand, setHand] = useState(false);
  const pan = useRef<{ x: number; y: number; sl: number; st: number } | null>(null);
  const onPanDown = (e: React.PointerEvent) => {   //캡처 단계에서 받아 그림 위의 글자 끌기 등 다른 일이 시작되지 않게 한다
    const s = scrollRef.current;
    if (!hand || !s || e.button !== 0) return;
    const r = s.getBoundingClientRect();
    if (e.clientX > r.left + s.clientWidth || e.clientY > r.top + s.clientHeight || (e.target as Element).closest("button")) return;   //스크롤 막대와 위쪽 버튼은 그대로 쓴다
    e.stopPropagation();
    e.preventDefault();
    pan.current = { x: e.clientX, y: e.clientY, sl: s.scrollLeft, st: s.scrollTop };
    s.setPointerCapture(e.pointerId);
  };
  const onPanMove = (e: React.PointerEvent) => {
    const p = pan.current, s = scrollRef.current;
    if (!p || !s) return;
    s.scrollLeft = p.sl - (e.clientX - p.x);
    s.scrollTop = p.st - (e.clientY - p.y);
  };
  const onPanUp = (e: React.PointerEvent) => {
    if (!pan.current) return;
    pan.current = null;
    scrollRef.current?.releasePointerCapture(e.pointerId);
  };
  const [addingBox, setAddingBox] = useState(false);
  const [addTool, setAddTool] = useState<"rect" | "trash" | "link" | "brush" | "censor">("rect"); //사각형 드래그 / 상자 누르면 삭제 / 상자 잇기 / 칠해서 지우기 / 칠해서 가리기(검열 붓, 12-03)
  const [censorHide, setCensorHide] = useState(true);   //검열 붓: true = 가리기, false = 가린 것 걷어 내기
  const [brush, setBrush] = useState(30); //지우기 붓 굵기 (이미지 px)
  const [toolsOpen, setToolsOpen] = useState(true);   //도구 줄 숨기기 (줄 맨 아래의 ‹). 숨기면 › 하나만 남는다
  //못 찾은 글자 찾기(Find missed) 버튼은 없앴다 (12-02. CHAT 의 "탐지누락 확인"이 대신한다)
  //이 쪽을 원본 그림으로 되돌린다 (도구 줄의 둥근 화살표): 상자를 전부 없애고 지운 그림·효과음 그림도 같이 버린다
  const clearBoxes = () => {
    const page = selectedPage;
    if (!page) return;
    setPageContents((prev) => ({ ...prev, [page]: [] }));
    setInpaintedImgs((prev) => {
      if (prev[page]?.startsWith("blob:")) URL.revokeObjectURL(prev[page]);
      const next = { ...prev };
      delete next[page];
      return next;
    });
    deleteErased(page);
    dropGpt(page);
    setProgress("This page is back to the original image");
  };
  const gptUrl = (page: string) => fileOf[page] && `${API}/projects/${encodeURIComponent(name)}/gpt/${encodeURIComponent(fileOf[page])}`;
  const dropGpt = (page: string) => {
    if (!gptImgs[page]) return;
    setGptImgs((prev) => { const next = { ...prev }; delete next[page]; return next; });
    const at = gptUrl(page);
    if (at) void fetch(at, { method: "DELETE" }).catch(() => {});
  };
  //Send GPT (12-04): 고른 쪽을 통째로 GPT 에 보내 번역된 그림을 받는다. 그 쪽의 상자·지운 그림은 비운다 (결과는 Translated 보기, Erased 는 없음)
  //요청은 6개 이하로 나눠 보낸다 (화면은 같은 서버에 동시에 6개까지만 보낸다). 백엔드가 쪽들을 동시에 32개까지 돌린다
  const sendGpt = async (picked: string[]) => {
    for (const page of picked) {
      setPageContents((prev) => ({ ...prev, [page]: [] }));
      if (inpaintedImgs[page]) {
        setInpaintedImgs((prev) => { if (prev[page]?.startsWith("blob:")) URL.revokeObjectURL(prev[page]); const next = { ...prev }; delete next[page]; return next; });
        deleteErased(page);
      }
    }
    let done = 0, bad = 0, why = "";
    setProgress(`Translating ${picked.length} pages with GPT...`);
    const groups = splitJobs(picked.map((p) => [p, [p]] as [string, string[]])).map((g) => g.map(([p]) => p));
    await Promise.all(groups.map(async (group) => {
      const form = new FormData();
      form.append("codex", JSON.stringify({ host: settings.codexHost.model, effort: settings.codexHost.effort, image: settings.renderCodex.image, quality: settings.renderCodex.quality }));
      form.append("target", settings.target);
      for (const [k, page] of group.entries()) {
        form.append("file", await (await fetch(page)).blob(), "image.png");
        if (censorImgs[page]) form.append("censor", await (await fetch(censorImgs[page])).blob(), `${k}.png`);
      }
      const got: { png?: string; error?: string }[] = await fetch(`${API}/codex_page`, { method: "POST", body: form }).then(okJson).catch((e) => group.map(() => ({ error: (e as Error).message })));
      await Promise.all(group.map(async (page, k) => {
        const g = got[k];
        if (!g?.png) { bad++; why = why || g?.error || "no picture"; return; }
        const blob = await (await fetch(`data:image/png;base64,${g.png}`)).blob();
        setGptImgs((prev) => ({ ...prev, [page]: URL.createObjectURL(blob) }));
        const at = gptUrl(page);
        if (at) await fetch(at, { method: "PUT", body: blob, headers: { "Content-Type": "image/png" } }).catch(() => {});
        setProgress(`Translating with GPT ${++done}/${picked.length}...`);
      }));
    }));
    setView("rendered");
    setProgress(bad ? `GPT: ${done} done · ${bad} failed · ${why}` : `GPT translated ${done} pages`);
  };
  //Delete 로 상자를 다 빼면 (12-03): 그 쪽의 지운 그림을 버리고 원본으로 (Erased 보기로 못 간다). 붓으로만 지운 쪽처럼 Delete 없이 상자가 없는 쪽은 그대로
  const deletedOn = useRef(new Set<string>());
  useEffect(() => {
    for (const page of deletedOn.current) {
      if ((pageContents[page] ?? []).length) continue;
      deletedOn.current.delete(page);
      if (!inpaintedImgs[page]) continue;
      setInpaintedImgs((prev) => {
        if (prev[page]?.startsWith("blob:")) URL.revokeObjectURL(prev[page]);
        const next = { ...prev };
        delete next[page];
        return next;
      });
      deleteErased(page);
      if (page === selectedPage) setView("original");
    }
  }, [pageContents]);
  //원상복구: 상자가 지운 자리를 원본으로 되돌리고 상자(번역)를 뺀다 → 그 자리는 다시 원문 (deleteBox 가 부른다)
  const restoreBox = async (id: number) => {
    const page = selectedPage, c = page ? pageContents[page]?.find((x) => x.id === id) : undefined;
    if (!page || !c) return;
    try {
      const erased = inpaintedImgs[page];
      if (erased) {
        await prepareModels();   //앱을 켠 뒤 처음이면 모델을 먼저 올린다 (안 하면 409 "AI models are not installed yet", 12-03)
        setErased(page, await post_pair("restore", page, erased, [eraseKeys(c)]));
      }
      removeBox(id);
    } catch (e) { setProgress(`Restore error: ${(e as Error).message}`); }
  };
  //TEXT 칸의 Delete 와 + 도구의 휴지통 (12-01. 예전의 Reset 과 합침): 이미 지운 상자(마스크가 있음)는 그 자리를 원본 그림으로 되돌리고 상자를 뺀다. 아직 안 읽은 상자는 지운 것이 없으니 상자만 뺀다
  //wiped = Erase 버튼으로 지운 상자 (12-03, PROCESS 전에도 지울 수 있게 되어 마스크 없이 지운 상자가 생겼다)
  const deleteBox = (id: number) => {
    const c = selectedPage ? pageContents[selectedPage]?.find((x) => x.id === id) : undefined;
    if (selectedPage) deletedOn.current.add(selectedPage);
    if (c?.mask || c?.wiped) void restoreBox(id); else removeBox(id);
  };
  //다시 지우기 (TEXT 패널의 Erase 버튼. 예전 이름 Advanced erase, 11-27): 고른 상자를 버튼 옆 톱니바퀴에서 고른 모델(settings.eraseWith: LaMa 또는 FLUX)로 다시 지운다 (Codex 는 12-03 에 뺌)
  const saveNow = (patch: Partial<AppSettings>) => {   //톱니바퀴에서 고른 값은 바로 저장한다 (설정 창을 안 거친다)
    setSettings((s) => ({ ...s, ...patch }));
    if (savedText) { const file = { ...JSON.parse(savedText), ...patch }; postSaved(file).then(() => setSavedText(JSON.stringify(file))).catch(() => {}); }
  };
  //상자마다: 그 자리를 원본으로 되돌리고(/restore) → 그 상자만 FLUX 로 지운다. 상자를 쪼개지 않게 조각을 크게(2048) 준다
  const advancedErase = async (ids: number[]) => {
    const page = selectedPage;
    const boxes = (page ? pageContents[page] ?? [] : []).filter((c) => ids.includes(c.id));
    if (!page || !boxes.length) return;
    let erased = inpaintedImgs[page] ?? page;   //아직 지운 그림이 없으면(PROCESS 전, 12-03) 원본에서 지운다
    const model = settings.eraseWith;
    try {
      await prepareModels();
      if (model === "flux") await prepareFlux();
      for (const [i, c] of boxes.entries()) {
        setProgress(`Erasing ${i + 1}/${boxes.length}...`);
        const restored = await post_pair("restore", page, erased, [eraseKeys(c)]);
        const image = await post_inpaint(inpaintModel, page, [c], restored, model, model === "flux" ? 2048 : undefined);
        URL.revokeObjectURL(restored);
        setErased(page, image);
        erased = image;
        editMany([c.id], { wiped: true, unerased: undefined });
      }
      setProgress(`Erase done · ${boxes.length}`);
    } catch (e) { setProgress(`Erase error: ${(e as Error).message}`); }
  };
  //붓으로 칠한 자리를 LaMa 로 지운다 (지운 이미지가 있으면 그 위에, 없으면 원본에)
  //검열 붓 한 획 (12-03): 그 쪽의 가린 자리 그림(쪽 크기)에 칠하거나(가리기) 걷어 내고(지우개) 저장한다. 다 걷어 내면 파일을 지운다
  const censorStroke = async (page: string, path: [number, number][]) => {
    const cv = document.createElement("canvas");
    cv.width = imgSize[0]; cv.height = imgSize[1];
    const g = cv.getContext("2d")!;
    if (censorImgs[page]) g.drawImage(await loadImage(censorImgs[page]), 0, 0, cv.width, cv.height);
    g.globalCompositeOperation = censorHide ? "source-over" : "destination-out";
    g.strokeStyle = "#000"; g.lineWidth = brush; g.lineCap = "round"; g.lineJoin = "round";
    g.beginPath();
    path.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    if (path.length === 1) g.lineTo(path[0][0] + 0.1, path[0][1]);
    g.stroke();
    const d = g.getImageData(0, 0, cv.width, cv.height).data;
    let any = false;
    for (let i = 3; i < d.length; i += 4) if (d[i]) { any = true; break; }
    const at = fileOf[page] && `${API}/projects/${encodeURIComponent(name)}/censor/${encodeURIComponent(fileOf[page])}`;
    const blob = any ? await new Promise<Blob>((ok) => cv.toBlob((b) => ok(b!), "image/png")) : null;
    setCensorImgs((prev) => {
      if (prev[page]?.startsWith("blob:")) URL.revokeObjectURL(prev[page]);
      const next = { ...prev };
      if (blob) next[page] = URL.createObjectURL(blob); else delete next[page];
      return next;
    });
    if (at) await fetch(at, blob ? { method: "PUT", body: blob, headers: { "Content-Type": "image/png" } } : { method: "DELETE" }).catch(() => {});
  };
  //검열 Clear (12-03): 그 쪽의 가린 자리를 모두 걷어 내고 파일을 지운다
  const censorClear = async (page: string) => {
    setCensorImgs((prev) => {
      if (prev[page]?.startsWith("blob:")) URL.revokeObjectURL(prev[page]);
      const next = { ...prev };
      delete next[page];
      return next;
    });
    if (fileOf[page]) await fetch(`${API}/projects/${encodeURIComponent(name)}/censor/${encodeURIComponent(fileOf[page])}`, { method: "DELETE" }).catch(() => {});
  };
  const eraseStroke = async (page: string, path: [number, number][]) => {
    const r = brush / 2, xs = path.map((q) => q[0]), ys = path.map((q) => q[1]);
    const x1 = Math.max(0, Math.floor(Math.min(...xs) - r)), y1 = Math.max(0, Math.floor(Math.min(...ys) - r));
    const x2 = Math.min(imgSize[0], Math.ceil(Math.max(...xs) + r)), y2 = Math.min(imgSize[1], Math.ceil(Math.max(...ys) + r));
    if (x2 - x1 < 2 || y2 - y1 < 2) return;
    const cv = document.createElement("canvas");
    cv.width = x2 - x1; cv.height = y2 - y1;
    const g = cv.getContext("2d")!;
    g.fillStyle = "#000"; g.fillRect(0, 0, cv.width, cv.height);
    g.strokeStyle = "#fff"; g.lineWidth = brush; g.lineCap = "round"; g.lineJoin = "round";
    g.beginPath();
    path.forEach(([x, y], i) => (i ? g.lineTo(x - x1, y - y1) : g.moveTo(x - x1, y - y1)));
    if (path.length === 1) g.lineTo(path[0][0] - x1 + 0.1, path[0][1] - y1);   //한 번 찍기 = 점
    g.stroke();
    const area: area = [x1, y1, x2, y2];
    setProgress("Erasing...");
    try {
      await handle_inpaint(inpaintModel, page, [{ id: -1, pos: area, mask_area: area, mask: cv.toDataURL("image/png").split(",")[1], word: "", page: 1, bubble: null }], inpaintedImgs[page], settings.brushWith);
      if (view === "original") setView("inpainted");
      setProgress("Erased");
    } catch (e) { setProgress(`Erase error: ${(e as Error).message}`); }
  };
  //잇기 (파워포인트 연결선처럼): 점에서 끌어 다른 점에 놓으면 잇고, 연결선을 끌어 빈 곳에 놓으면 끊는다. detach = 끌고 있는 연결선의 끝 상자
  const [linkDrag, setLinkDrag] = useState<{ from: number; detach?: number; x: number; y: number } | null>(null);
  //묶음이 바뀐 상자는 다시 읽고 다시 번역해야 한다. mask 를 지우면 다음 PROCESS 가 그 페이지를 다시 찾고 읽는다
  const fresh = (c: Content): Content => ({ ...c, word: "", translated: undefined, groupText: undefined, mask: undefined });
  //상자 하나를 묶음에서 빼고 남은 순서를 1 부터 다시 매긴다. 하나만 남은 묶음은 푼다
  //keep: 그 상자를 지우거나 원상복구할 때. 남은 상자는 제 몫의 번역을 그대로 둔다 (잇기를 바꿀 때만 다시 읽게 비운다)
  const ungroup = (cs: Content[], id: number, keep = false) => {
    const g = cs.find((c) => c.id === id)?.group;
    if (g == null) return cs;
    const rest = cs.filter((c) => c.group === g && c.id !== id).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
    const reset = (c: Content) => (keep ? c : fresh(c));
    return cs.map((c) => {
      const k = rest.indexOf(c);
      if (c.id !== id && k < 0) return c;
      return c.id === id || rest.length < 2 ? { ...reset(c), group: undefined, order: undefined, groupText: undefined } : { ...reset(c), order: k + 1 };
    });
  };
  //a 뒤에 b 를 잇는다. a 가 묶음이 없으면 새 묶음(a=1, b=2)
  const linkIn = (cs: Content[], a: number, b: number) => {
    const A = cs.find((c) => c.id === a);
    if (!A || a === b || (A.group != null && cs.find((c) => c.id === b)?.group === A.group)) return cs;
    cs = ungroup(cs, b);
    const g = A.group ?? cs.reduce((m, c) => Math.max(m, c.group ?? 0), 0) + 1;
    const last = A.group != null ? cs.filter((c) => c.group === g).reduce((m, c) => Math.max(m, c.order ?? 0), 0) : 1;
    return cs.map((c) => (c.id === b ? { ...fresh(c), group: g, order: last + 1 } : c.id === a || (A.group != null && c.group === g) ? { ...fresh(c), group: g, order: c.order ?? 1 } : c));
  };
  const linkDot = (c: Content) => [(c.pos[0] + c.pos[2]) / 2, c.pos[1]] as const;
  const onLinkMove = (e: React.PointerEvent) => {
    if (linkDrag) { const [x, y] = toImg(e); setLinkDrag({ ...linkDrag, x, y }); }
  };
  //놓은 자리 가까운 점의 상자에 잇는다. 연결선을 끌던 중이면 원래 끝 상자는 먼저 뺀다 (빈 곳에 놓으면 빼기만)
  const onLinkUp = () => {
    const page = selectedPage, d = linkDrag;
    setLinkDrag(null);
    if (!page || !d) return;
    const r = imgSize[0] / 110;
    setPageContents((prev) => {
      let cs = prev[page] ?? [];
      const to = cs.find((c) => c.id !== d.from && Math.hypot(linkDot(c)[0] - d.x, linkDot(c)[1] - d.y) < r * 2.5);
      if (d.detach != null && to?.id === d.detach) return prev;
      if (d.detach != null) cs = ungroup(cs, d.detach);
      if (to) cs = linkIn(cs, d.from, to.id);
      return { ...prev, [page]: cs };
    });
  };
  const unlinkDot = (id: number) => {
    const page = selectedPage;
    if (page) setPageContents((prev) => ({ ...prev, [page]: ungroup(prev[page] ?? [], id) }));
  };
  const [addRect, setAddRect] = useState<[number, number, number, number] | null>(null);
  const [penPath, setPenPath] = useState<[number, number][]>([]);
  const addStart = useRef<[number, number] | null>(null);
  const toImg = (e: React.PointerEvent): [number, number] => {
    const r = canvasRef.current!.getBoundingClientRect();
    return [Math.round(((e.clientX - r.left) / r.width) * imgSize[0]), Math.round(((e.clientY - r.top) / r.height) * imgSize[1])];
  };
  const onAddDown = (e: React.PointerEvent) => {
    if (e.button !== 0 || !selectedPage) return;
    const at = toImg(e);
    if (addTool === "trash") {   //누른 자리에 있는 상자 중 가장 작은 것을 없앤다. 이미 지운 상자(마스크가 있음)는 그 자리를 원본 그림으로 되돌린다 (12-01. 아직 안 읽은 상자는 지운 것이 없으니 상자만 뺀다)
      const hit = (pageContents[selectedPage] ?? []).filter((c) => at[0] >= c.pos[0] && at[0] <= c.pos[2] && at[1] >= c.pos[1] && at[1] <= c.pos[3])
        .sort((a, b) => (a.pos[2] - a.pos[0]) * (a.pos[3] - a.pos[1]) - (b.pos[2] - b.pos[0]) * (b.pos[3] - b.pos[1]))[0];
      if (hit) deleteBox(hit.id);
      return;
    }
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    addStart.current = at;
    if (addTool === "brush" || addTool === "censor") setPenPath([at]);
    else setAddRect([...at, ...at] as [number, number, number, number]);
  };
  const onAddMove = (e: React.PointerEvent) => {
    if (!addStart.current) return;
    const [x, y] = toImg(e), [sx, sy] = addStart.current;
    if (addTool === "brush" || addTool === "censor") setPenPath((p) => [...p, [x, y]]);
    else setAddRect([Math.min(sx, x), Math.min(sy, y), Math.max(sx, x), Math.max(sy, y)]);
  };
  const onAddUp = () => {
    const page = selectedPage;
    if (addTool === "brush" || addTool === "censor") {
      if (addStart.current && page && penPath.length) void (addTool === "censor" ? censorStroke(page, penPath) : eraseStroke(page, penPath));
      addStart.current = null;
      setPenPath([]);
      return;
    }
    const r = addRect;
    addStart.current = null;
    setAddRect(null);
    setPenPath([]);
    if (!r || !page || r[2] - r[0] < 4 || r[3] - r[1] < 4) return;
    const id = (pageContents[page] ?? []).reduce((m, x) => Math.max(m, x.id), -1) + 1;
    setPageContents((prev) => ({ ...prev, [page]: [...(prev[page] ?? []), { id, pos: r, word: "", page: 1, bubble: null, user: true, sfx: true }] }));   //그린 상자는 처음엔 Auto(효과음 모델)
    setSelected([id]);   //그린 상자를 고른다 → 옆에 Agent detect 버튼이 뜬다 (12-02)
    setProgress("Box added · run OCR or PROCESS");
  };
  const curInpainted = selectedPage ? inpaintedImgs[selectedPage] : undefined;
  const curContents = selectedPage ? pageContents[selectedPage] : undefined;
  //보고 있는 쪽의 효과음 상자를 아직 안 쟀으면 잰다 (불러온 프로젝트, 새로 그린 상자, 번역문이 새로 생긴 상자)
  useEffect(() => {
    if (selectedPage && curInpainted) void ensureLooks(selectedPage, curContents, curInpainted);
  }, [selectedPage, curInpainted, curContents]);
  //화면에 그려진 번역 글자의 자리 (상자 id 별). 대사·효과음 모두 캔버스가 그리며 알려준다
  const [frames, setFrames] = useState<Map<number, Frame>>(new Map());
  const hasInpainted = !!curInpainted;
  const curGpt = selectedPage && !curInpainted ? gptImgs[selectedPage] : undefined;   //Send GPT 그림: 지운 그림이 없는 쪽만 (PROCESS·Erase 로 지운 그림이 생기면 원래 방식으로)
  const hasRendered = !!curGpt || !!curContents?.some((c) => c.translated);
  const shownView: View = view === "rendered" && hasRendered ? "rendered" : view !== "original" && hasInpainted ? "inpainted" : "original";

  useEffect(() => {
    if (!selectedPage || !canvasRef.current) return;
    const canvas = canvasRef.current;
    let stale = false;
    (async () => {
      await ensureFont(font);
      const gpt = shownView === "rendered" && curGpt;   //GPT 그림은 그대로 보인다 (상자 글자를 얹지 않음)
      const image = await loadImage(gpt || (shownView === "original" ? selectedPage : curInpainted ?? selectedPage));
      const W = image.naturalWidth, H = image.naturalHeight, cs = gpt ? [] : withSfxFont(curContents ?? [], W);
      await ensureBoxFonts(cs);
      await loadMasks(cs);
      if (stale) return;
      const rendered = shownView === "rendered";
      setFrames(renderPage(canvas, image, shout(nonSfx(cs)), font, rendered, cs, rendered ? (ctx) => drawSfx(ctx, cs, W, H, sfxOpts) : undefined));   //효과음은 잰 값으로 캔버스가 그린다 (sfx.ts)
      setImgSize([image.naturalWidth, image.naturalHeight]);
    })().catch((e) => setProgress(`Error: ${(e as Error).message}`));
    return () => {
      stale = true;
    };
  }, [selectedPage, curInpainted, curGpt, curContents, font, shownView, upper, sfxFont.family, settings.renderFont, langSet, fontSets]);

  //번호는 프로젝트 안 순서(0001_...) 그대로. 폴더 선택 미지원 브라우저면 zip 다운로드
  //EXPORT 는 항상 전체 페이지 (선택과 무관)
  const handle_export = async () => {
    const targets = pages;
    if (!targets.length) return;
    const desktop = isDesktopApp();
    const folder = desktop ? await pickFolderDesktop() : null;
    const dir = desktop ? undefined : await pickFolder();
    if ((desktop && folder === null) || dir === null) return; //취소
    await ensureFont(font);
    const measured: PageContents = {};
    for (const page of targets) measured[page] = (await ensureLooks(page)) ?? []; //불러온 프로젝트처럼 아직 효과음을 안 잰 페이지
    const files: ExportFile[] = [];
    let done = 0;
    await parallel(targets, 4, async (page) => {   //4장씩 동시에 (코하루와 같음)
      const gpt = !inpaintedImgs[page] && gptImgs[page];   //Send GPT 쪽은 받은 그림 그대로 (12-04)
      const i = pages.indexOf(page), base = gpt || (inpaintedImgs[page] ?? page);
      const image = await loadImage(base), W = image.naturalWidth, H = image.naturalHeight, cs = gpt ? [] : withSfxFont(measured[page], W);
      await ensureBoxFonts(cs);
      const file = { name: pageFileName(i, names?.[i]), blob: await renderToPng(base, shout(nonSfx(cs)), font, cs, (ctx) => drawSfx(ctx, cs, W, H, sfxOpts)) };
      if (folder) await saveToFolderDesktop(folder, file);
      else if (dir) await saveToFolder(dir, file);
      else files.push(file);
      setProgress(`Exporting ${++done}/${targets.length}...`);
    });
    if (!folder && !dir) await downloadZip(name, files);
    setProgress(`Exported ${targets.length} pages`);
  };

  //실행 모드 (PROCESS 버튼의 드롭다운으로 고름). 왼쪽 버튼을 눌러야 실행된다
  type Action = "process" | "detect" | "ocr" | "translate" | "inpaint" | "render";
  const [action, setAction] = useState<Action>("process");
  const ACTIONS: { value: Action; label: string }[] = [
    { value: "process", label: "PROCESS" },
    { value: "detect", label: "DETECT" },
    { value: "ocr", label: "OCR" },
    { value: "translate", label: "TRANSLATE" },
    { value: "inpaint", label: "INPAINT" },
    { value: "render", label: "RENDER" },
  ];
  const run_action = async () => {
    if (action === "process") return setProcessDialog(targetPages);
    if (action === "render") return setView("rendered");
    return run_step(action);
  };

  //단계 하나만 선택한 페이지 전부에 실행
  const run_step = async (step: "detect" | "ocr" | "translate" | "inpaint") => {
    const label = { detect: "DETECT", ocr: "OCR", translate: "TRANSLATE", inpaint: "INPAINT" }[step];
    const doing = { detect: "Detecting", ocr: "Reading", translate: "Translating", inpaint: "Inpainting" }[step];   //하는 중에는 ~ing... (12-03)
    if (step !== "translate") await prepareModels();
    if (step === "ocr") await prepareOcr();
    if (step === "translate") await handle_translate_pages(targetPages);
    else for (const [i, page] of targetPages.entries()) {
      setProgress(`${doing} ${i + 1}/${targetPages.length}...`);
      if (step === "detect") await handle_detect(page);
      else if (step === "ocr") await handle_ocr(page);
      else await handle_inpaint(inpaintModel, page);
    }
    if (step === "inpaint") setView("inpainted");
    setProgress(`${label} done · ${targetPages.length} pages`);
  };

  //알림 (오른쪽 위 카드). 에러는 직접 닫을 때까지 남는다
  const [toasts, setToasts] = useState<Toast[]>([]);
  const toastId = useRef(0);
  const notify = (t: Omit<Toast, "id">) => setToasts((prev) => [...prev.slice(-3), { ...t, id: ++toastId.current }]);
  const closeToast = useCallback((id: number) => setToasts((prev) => prev.filter((t) => t.id !== id)), []);

  const run = async (fn: () => Promise<unknown>) => {
    try {
      await fn();
    } catch (e) {
      if (/API key/i.test(String((e as Error)?.message))) { setNeedKey(true); setSettingsOpen(true); }   //키가 없거나 틀리면 설정 Models 탭을 띄운다
      const { title, description } = describeError(e);
      setProgress(`Error: ${title}`);
      notify({ kind: "error", title, description });
    }
  };

  const contents = pageContents[selectedPage!] ?? [];
  useEffect(() => setSelected([]), [selectedPage]);   //쪽을 바꾸면 고른 것을 푼다 (상자 id 는 쪽마다 따로라 다른 쪽의 같은 번호가 골라진다)
  //번역 글자 끌어 옮기기(dx, dy). 끄는 동안은 테두리만 따라가고, 놓으면 상자에 적어 다시 그린다
  //done: 놓은 뒤 새 자리에 그려질 때까지 테두리를 놓은 자리에 둔다
  const [textDrag, setTextDrag] = useState<{ id: number; sx: number; sy: number; dx: number; dy: number; done?: boolean } | null>(null);
  const startTextDrag = (e: React.PointerEvent, id: number) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    if (e.ctrlKey || e.metaKey) return pick(id, true);   //Ctrl+클릭: 고른 것에 넣거나 빼기만 (끌지 않는다)
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    setSelected([id]);
    const [x, y] = toImg(e);
    setTextDrag({ id, sx: x, sy: y, dx: 0, dy: 0 });
  };
  const onTextMove = (e: React.PointerEvent) => {
    const d = textDrag;
    if (!d || d.done) return;
    const [x, y] = toImg(e);
    setTextDrag({ ...d, dx: x - d.sx, dy: y - d.sy });
  };
  const onTextUp = () => {
    const d = textDrag, c = d && contents.find((x) => x.id === d.id);
    if (!d || d.done) return;
    if (!c || (!d.dx && !d.dy)) return setTextDrag(null);   //안 움직였으면 고르기만
    editContent(d.id, { move: [(c.move?.[0] ?? 0) + d.dx, (c.move?.[1] ?? 0) + d.dy] });
    setTextDrag({ ...d, done: true });
    setTimeout(() => setTextDrag((cur) => (cur === null || cur.id !== d.id || !cur.done ? cur : null)), 4000);   //자리가 끝내 안 바뀌면 테두리를 풀어 준다
  };
  const dragFrame = textDrag ? frames.get(textDrag.id) : undefined;
  useEffect(() => {
    setTextDrag((cur) => (cur?.done ? null : cur));   //놓은 뒤 그 글자가 새 자리에 그려졌다 → 테두리는 이제 새 자리를 따른다
  }, [dragFrame]);
  //상자 크기 바꾸기 (11-28): 글자를 하나 고르면 그 글자 자리(c.box, 없으면 그려진 글자 테두리)에 손잡이 8개. 끌면 자리가 바뀌고 놓으면 c.box 로 적는다 (옮긴 양 move 는 자리에 합친다)
  //상자 돌리기 (11-29): 자리는 돌리기 전 직사각형 + 각도(ang, 도, 시계 방향 +). 손잡이는 돌아간 모양으로 그리고, 위의 둥근 손잡이를 끌면 돌아간다 (놓으면 rotate_set)
  //rect = 돌리기 전 자리 (가운데 (px, py) 를 축으로 ang 만큼 돌린 모양). 끄는 동안 축은 그대로, 놓을 때 새 가운데를 페이지 좌표로 옮겨 적는다
  const [boxDrag, setBoxDrag] = useState<{ id: number; handle: string; px: number; py: number; ang: number; start: area; rect: area } | null>(null);
  const boxOf = (id: number): { rect: area; ang: number } | undefined => {
    const c = contents.find((x) => x.id === id), f = frames.get(id);
    if (!f) return undefined;
    const [mx, my] = c?.move ?? [0, 0];
    return { rect: c?.box ? [c.box[0] + mx, c.box[1] + my, c.box[2] + mx, c.box[3] + my] : f.box ? (f.box as area) : [f.cx + f.x, f.cy + f.y, f.cx + f.x + f.w, f.cy + f.y + f.h], ang: f.angle };   //파란 테두리 = 글자를 맞춰 넣는 자리 (11-29)
  };
  //(x, y) 를 (px, py) 축으로 a 도 돌린 자리
  const turn = (x: number, y: number, px: number, py: number, a: number): [number, number] => {
    const t = (a * Math.PI) / 180, c = Math.cos(t), s = Math.sin(t);
    return [px + (x - px) * c - (y - py) * s, py + (x - px) * s + (y - py) * c];
  };
  const startBoxDrag = (e: React.PointerEvent, id: number, handle: string, rect: area, ang: number) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    setBoxDrag({ id, handle, px: (rect[0] + rect[2]) / 2, py: (rect[1] + rect[3]) / 2, ang, start: rect, rect });
  };
  const onBoxMove = (e: React.PointerEvent) => {
    const d = boxDrag;
    if (!d) return;
    const [ex, ey] = toImg(e);
    if (d.handle === "rot") return setBoxDrag({ ...d, ang: (Math.atan2(ey - d.py, ex - d.px) * 180) / Math.PI + 90 });   //위쪽 손잡이: 축에서 손잡이 쪽이 위가 되게
    const [x, y] = turn(ex, ey, d.px, d.py, -d.ang), r: area = [...d.start];   //돌리기 전 자리의 좌표로
    if (d.handle.includes("w")) r[0] = Math.min(x, r[2] - 10);
    if (d.handle.includes("e")) r[2] = Math.max(x, r[0] + 10);
    if (d.handle.includes("n")) r[1] = Math.min(y, r[3] - 10);
    if (d.handle.includes("s")) r[3] = Math.max(y, r[1] + 10);
    setBoxDrag({ ...d, rect: r });
  };
  const onBoxUp = () => {
    const d = boxDrag;
    if (!d) return;
    setBoxDrag(null);
    if (d.handle === "rot") return editContent(d.id, { rotate_set: Math.round((((d.ang % 360) + 540) % 360 - 180) * 10) / 10 });   //-180~180
    if (!d.rect.some((v, i) => v !== d.start[i])) return;
    const [cx, cy] = turn((d.rect[0] + d.rect[2]) / 2, (d.rect[1] + d.rect[3]) / 2, d.px, d.py, d.ang), w = (d.rect[2] - d.rect[0]) / 2, h = (d.rect[3] - d.rect[1]) / 2;   //새 가운데 (페이지 좌표)
    //손잡이로 자리를 바꾸면 (12-03, 사용자 결정): 그때 그려진 글자 크기를 고정한다 → 크기를 줄여 맞추지 않고, 한 줄에 안 들어가면 바로 줄을 바꾼다 (대사·효과음)
    const c = contents.find((x) => x.id === d.id), drawn = frames.get(d.id)?.size;
    //처음 손잡이를 쓸 때 원래 크기를 size0 에 적어 둔다 (Unmove 가 그대로 되돌린다. null = 자동 크기였음)
    const keep = c && c.size0 === undefined ? { size0: c.size ?? null } : {};
    editContent(d.id, { box: [cx - w, cy - h, cx + w, cy + h].map(Math.round) as area, move: undefined, ...keep, ...(c?.size == null && drawn ? { size: Math.round(drawn) } : {}) });
  };
  //탐지 상자 옮기기·크기 바꾸기 (12-02): TEXT 칸에서 하나 고르면 그림 위 주황 상자(pos)에 손잡이 8개. 안쪽을 끌면 옮기고, 손잡이를 끌면 넓히거나 줄인다
  //원문·번역·마스크는 그대로 두고 pos 만 바꾼다 (Codex 는 이 자리를 잘라 보낸다). 옛 자리로 그린 Codex 그림(art)은 뺀다
  //그림 위 상자의 왼쪽 맨 위에 작은 번호 (12-02): 색 칸 안에 흰 글자. 크기는 쪽 폭에 맞춘다 (그림 좌표)
  const boxNo = (c: Content, color: string) => {
    const s = imgSize[0] / 75, w = s * (0.75 + 0.6 * String(c.id).length);
    return (
      <g data-box-no={c.id} className="pointer-events-none">
        <rect x={c.pos[0]} y={c.pos[1]} width={w} height={s * 1.3} fill={color} />
        <text x={c.pos[0] + w / 2} y={c.pos[1] + s * 1.0} fontSize={s} fill="#fff" textAnchor="middle" fontWeight={600}>{c.id}</text>
      </g>
    );
  };
  //deg = 돌린 각도 (12-03, 상자 위 둥근 손잡이 "rot"). 돌린 상자의 손잡이는 상자 안쪽 방향으로 늘리고 줄인다 (맞은편 변은 그 자리에)
  const [posDrag, setPosDrag] = useState<{ id: number; handle: string; sx: number; sy: number; start: area; rect: area; deg0: number; deg: number } | null>(null);
  const startPosDrag = (e: React.PointerEvent, id: number, handle: string, rect: area, deg = 0) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    if (handle === "move" && (e.ctrlKey || e.metaKey)) return pick(id, true);   //Ctrl+클릭: 고른 것에서 빼기 (끌지 않는다)
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    const [x, y] = toImg(e);
    setPosDrag({ id, handle, sx: x, sy: y, start: rect, rect, deg0: deg, deg });
  };
  const onPosMove = (e: React.PointerEvent) => {
    const d = posDrag;
    if (!d) return;
    const [x, y] = toImg(e), [W, H] = imgSize, s = d.start, cx = (s[0] + s[2]) / 2, cy = (s[1] + s[3]) / 2;
    if (d.handle === "rot") {   //가운데에서 손 쪽 방향 = 상자 위쪽. 0도 근처(±3도)는 0 으로
      const a = ((Math.round((Math.atan2(y - cy, x - cx) * 180) / Math.PI + 90) % 360) + 540) % 360 - 180;
      return setPosDrag({ ...d, deg: Math.abs(a) <= 3 ? 0 : a });
    }
    if (d.handle === "move") {
      const dx = d.deg ? x - d.sx : Math.max(-s[0], Math.min(W - s[2], x - d.sx)), dy = d.deg ? y - d.sy : Math.max(-s[1], Math.min(H - s[3], y - d.sy));
      return setPosDrag({ ...d, rect: [s[0] + dx, s[1] + dy, s[2] + dx, s[3] + dy] });
    }
    const t = (d.deg * Math.PI) / 180, cs = Math.cos(t), sn = Math.sin(t);
    const lx = cx + (x - cx) * cs + (y - cy) * sn, ly = cy - (x - cx) * sn + (y - cy) * cs;   //손 자리를 돌리기 전 상자의 좌표로
    const [L, T, Rt, B] = d.deg ? [-Infinity, -Infinity, Infinity, Infinity] : [0, 0, W, H];
    let r: area = [...s];
    if (d.handle.includes("w")) r[0] = Math.max(L, Math.min(lx, r[2] - 10));
    if (d.handle.includes("e")) r[2] = Math.min(Rt, Math.max(lx, r[0] + 10));
    if (d.handle.includes("n")) r[1] = Math.max(T, Math.min(ly, r[3] - 10));
    if (d.handle.includes("s")) r[3] = Math.min(B, Math.max(ly, r[1] + 10));
    if (d.deg) {   //가운데가 옮겨 간 만큼을 다시 돌려서 쪽 좌표의 가운데로
      const ox = (r[0] + r[2]) / 2 - cx, oy = (r[1] + r[3]) / 2 - cy, hw = (r[2] - r[0]) / 2, hh = (r[3] - r[1]) / 2;
      const nx = cx + ox * cs - oy * sn, ny = cy + ox * sn + oy * cs;
      r = [nx - hw, ny - hh, nx + hw, ny + hh];
    }
    setPosDrag({ ...d, rect: r });
  };
  const onPosUp = () => {
    const d = posDrag;
    if (!d) return;
    setPosDrag(null);
    if (!d.rect.some((v, i) => v !== d.start[i]) && d.deg === d.deg0) return;
    editContent(d.id, { pos: d.rect.map(Math.round) as area, pos_rot: d.deg || undefined, art: undefined });
  };
  //돌린 상자를 그림 위에 그릴 때의 SVG 돌리기 (12-03)
  const rotOf = (c: Content) => (c.pos_rot ? `rotate(${c.pos_rot} ${(c.pos[0] + c.pos[2]) / 2} ${(c.pos[1] + c.pos[3]) / 2})` : undefined);
  //휠로 글자 크기 (11-28): 고른 글자 위에서 휠을 굴리면 고른 것 전부의 Size px 가 10% 씩 커지거나 작아진다. Size px 가 없으면 지금 그려진 크기에서 시작
  const viewRef = useRef<HTMLDivElement>(null);
  const wheelRef = useRef<(e: WheelEvent) => void>(() => {});
  wheelRef.current = (e: WheelEvent) => {
    if (e.ctrlKey) {   //Ctrl+휠 = 확대·축소 (한 칸에 10%). 브라우저의 쪽 확대는 막는다
      e.preventDefault();
      const c = canvasRef.current;
      if (!c || !imgSize[0]) return;
      const r = c.getBoundingClientRect();
      zoomAt.current = { fx: (e.clientX - r.left) / r.width, fy: (e.clientY - r.top) / r.height, x: e.clientX, y: e.clientY };
      setZoom(Math.max(0.1, Math.min(8, (r.width / imgSize[0]) * (e.deltaY < 0 ? 1.1 : 1 / 1.1))));
      setFit("zoom");
      return;
    }
    const el = (e.target as Element | null)?.closest?.("[data-text],[data-boxfor]") as HTMLElement | SVGElement | null;
    const id = el ? Number(el.getAttribute("data-text") ?? el.getAttribute("data-boxfor")) : NaN;
    const page = selectedPage;
    if (!page || !selected.includes(id)) return;
    e.preventDefault();
    const up = e.deltaY < 0;
    const sizes = new Map(selected.map((i) => {
      const c = contents.find((x) => x.id === i);
      const cur = Math.round(c?.size ?? frames.get(i)?.size ?? c?.font_size ?? 40);
      const next = Math.round(cur * (up ? 1.1 : 1 / 1.1));
      return [i, Math.max(4, Math.min(999, next === cur ? cur + (up ? 1 : -1) : next))];
    }));
    setPageContents((prev) => ({ ...prev, [page]: (prev[page] ?? []).map((c) => (sizes.has(c.id) ? { ...c, size: sizes.get(c.id) } : c)) }));
  };
  useEffect(() => {
    const el = scrollRef.current;   //그림 밖 회색 자리에서 Ctrl+휠을 돌려도 확대되게 그림 칸 전체에서 받는다
    if (!el) return;
    const on = (e: WheelEvent) => wheelRef.current(e);
    el.addEventListener("wheel", on, { passive: false });   //React 의 onWheel 은 페이지 스크롤을 못 막는다
    return () => el.removeEventListener("wheel", on);
  }, []);
  //확대·축소한 뒤: 마우스 아래에 있던 그림 자리가 그대로 마우스 아래에 오게 스크롤을 옮긴다
  useLayoutEffect(() => {
    const a = zoomAt.current, c = canvasRef.current, s = scrollRef.current;
    if (!a || !c || !s) return;
    zoomAt.current = null;
    const r = c.getBoundingClientRect();
    s.scrollLeft += r.left + a.fx * r.width - a.x;
    s.scrollTop += r.top + a.fy * r.height - a.y;
  }, [zoom, fit]);
  //보기 조절 창의 − · + 버튼: 10% 단위로 줄이고 키운다 (77% → 80% → 90% …). 화면 가운데에 보이던 자리가 그대로 가운데에 있게
  const zoomStep = (dir: 1 | -1) => {
    const c = canvasRef.current, s = scrollRef.current;
    if (!c || !s || !imgSize[0]) return;
    const r = c.getBoundingClientRect(), q = s.getBoundingClientRect(), x = q.left + s.clientWidth / 2, y = q.top + s.clientHeight / 2;
    const pct = Math.round((r.width / imgSize[0]) * 100);
    const next = Math.max(10, Math.min(800, dir > 0 ? Math.floor(pct / 10) * 10 + 10 : Math.ceil(pct / 10) * 10 - 10));
    zoomAt.current = { fx: (x - r.left) / r.width, fy: (y - r.top) / r.height, x, y };
    setZoom(next / 100);
    setFit("zoom");
  };
  //지금 보이는 배율 = 화면의 그림 폭 ÷ 그림 폭 (맞춤 방식·창 크기·쪽이 바뀔 때마다 다시 잰다)
  useEffect(() => {
    const c = canvasRef.current;
    if (!c) return;
    const ro = new ResizeObserver(() => setShownScale(imgSize[0] ? c.getBoundingClientRect().width / imgSize[0] : 0));
    ro.observe(c);
    return () => ro.disconnect();
  }, [imgSize]);
  //Ctrl+0 = 화면 맞춤으로 되돌린다 (브라우저의 쪽 확대 되돌리기는 막는다)
  useEffect(() => {
    const on = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key === "0") { e.preventDefault(); setFit("page"); } };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, []);
  //뒤틀기 창(Warp Text)·기울기 막대(Skew) (11-28): 고른 효과음에 건다. 바꾸는 대로 보이고 Cancel 이면 열기 전 값으로
  //창에서 바꾼 칸만 고른 상자들에 넣는다: 다른 칸과 다른 상자의 값은 그대로
  //letter: By letter 로 고른 글자 자리. 있으면 그 글자의 뒤틀기(chars[letter].warp)를 고친다 (상자 하나만)
  const [warpFor, setWarpFor] = useState<{ ids: number[]; before: Record<number, Warp | undefined>; value: Warp; letter?: number } | null>(null);
  const openWarp = useCallback((ids: number[], letter?: number) => {
    const sfx = contents.filter((c) => c.sfx && ids.includes(c.id));
    if (!sfx.length) return;
    if (letter != null) return setWarpFor({ ids: [sfx[0].id], letter, before: { [sfx[0].id]: charOf(sfx[0], letter)?.warp }, value: { ...NO_WARP, ...(charOf(sfx[0], letter)?.warp ?? sfx[0].warp) } });
    setWarpFor({ ids: sfx.map((c) => c.id), before: Object.fromEntries(sfx.map((c) => [c.id, c.warp])), value: { ...NO_WARP, ...sfx[0].warp } });
  }, [contents]);
  //글자 하나의 서식을 고친다 (By letter). 값이 undefined 면 그 칸을 지우고, 남은 것이 없으면 그 글자의 서식을 지운다
  const editChar = useCallback((id: number, index: number, patch: Partial<CharStyle>) => {
    const page = selectedPage;
    if (!page) return;
    setPageContents((prev) => ({ ...prev, [page]: (prev[page] ?? []).map((c) => {
      const ch = (c.translated ?? "")[index];
      if (c.id !== id || !ch) return c;
      const next: CharStyle = { ...charOf(c, index), ...patch, ch };
      for (const k of Object.keys(next) as (keyof CharStyle)[]) if (next[k] === undefined) delete next[k];
      const chars = { ...(c.chars ?? {}) };
      if (Object.keys(next).length > 1) chars[index] = next; else delete chars[index];
      return { ...c, chars: Object.keys(chars).length ? chars : undefined };
    }) }));
  }, [selectedPage]);
  const changeWarp = (w: Warp) => {
    const page = selectedPage, d = warpFor;
    if (!page || !d) return;
    setWarpFor({ ...d, value: w });
    const part = Object.fromEntries(Object.entries(w).filter(([k, v]) => d.value[k as keyof Warp] !== v)) as Partial<Warp>;
    if (d.letter != null) {   // 글자 하나: 처음 열 때 그 글자 값이 없으면 상자 전체 값에서 시작한다
      const c = contents.find((x) => x.id === d.ids[0]);
      if (c) editChar(c.id, d.letter, { warp: cleanWarp({ ...NO_WARP, ...(charOf(c, d.letter)?.warp ?? c.warp), ...part }) });
      return;
    }
    setPageContents((prev) => ({ ...prev, [page]: (prev[page] ?? []).map((c) => (d.ids.includes(c.id) ? { ...c, warp: cleanWarp({ ...NO_WARP, ...c.warp, ...part }) } : c)) }));
  };
  const cancelWarp = () => {
    const page = selectedPage, d = warpFor;
    setWarpFor(null);
    if (page && d && d.letter != null) return editChar(d.ids[0], d.letter, { warp: d.before[d.ids[0]] });
    if (page && d) setPageContents((prev) => ({ ...prev, [page]: (prev[page] ?? []).map((c) => (c.id in d.before ? { ...c, warp: d.before[c.id] } : c)) }));
  };
  //고른 여러 상자의 서식을 한 번에 바꾼다 (TEXT 목록 위 Select 줄 아래의 칸, 11-27)
  //Codex 로 효과음을 그려 상자에 그림(art)으로 넣는다 (12-02). 돌려주는 것: 그린 상자 수
  //jobs = [쪽, 상자들] 여러 개를 요청 하나로 (12-03). 돌려주는 것: 그린 상자 수
  //Codex 요청이 통째로 실패하면 기다리던 상자(hold)를 폰트로 그린다
  const unhold = (jobs: [string, Content[]][]) => setPageContents((prev) => {
    const next = { ...prev };
    for (const [page, cs] of jobs) { const ids = new Set(cs.map((c) => c.id)); next[page] = (prev[page] ?? []).map((c) => (ids.has(c.id) ? { ...c, hold: undefined } : c)); }
    return next;
  });
  const codexLetter = async (jobs: [string, Content[]][]) => {
    const todo = jobs.map(([page, cs]) => [page, cs.filter((c) => c.sfx && c.translated?.trim())] as [string, Content[]]).filter(([, cs]) => cs.length);
    if (!todo.length) return 0;
    const got = await post_letter(todo.map(([page, cs]) => [page, cs, censorImgs[page]]), settings.renderCodex, settings.codexHost);
    //그림을 넣으면서 hold 를 같이 뗀다 (한 번에 바꿔야 폰트 글자가 잠깐 보이지 않는다). 실패한 상자는 폰트로 그린다
    setPageContents((prev) => {
      const next = { ...prev };
      todo.forEach(([page, cs], k) => {
        const sent = new Set(cs.map((c) => c.id));
        next[page] = (prev[page] ?? []).map((c) => { if (!sent.has(c.id)) return c; const g = got[k]?.[c.id]; return g?.png ? { ...c, hold: undefined, art: { png: g.png, text: g.text!, box: g.box! } } : { ...c, hold: undefined }; });
      });
      return next;
    });
    const bad = got.flatMap((g) => Object.values(g)).filter((g) => g.error);
    if (bad.length) setProgress(`Render with Codex: ${bad.length} failed · ${bad[0].error}`);
    return todo.reduce((n, [, cs]) => n + cs.length, 0) - bad.length;
  };
  //다시 그리기 (TEXT 칸의 Render 버튼, 12-01): Font = 그 글자에 따로 고른 폰트와 Codex 그림을 지워 설정의 폰트(효과음은 큰 글씨·작은 글씨 폰트)로 다시 그린다
  //Codex (12-02) = 고른 효과음을 Codex 가 원본 글씨 모양대로 그린다 (대사는 폰트 그대로)
  const renderAgain = (ids: number[]) => {
    const page = selectedPage;
    if (settings.renderWith === "codex") {
      const boxes = (page ? pageContents[page] ?? [] : []).filter((c) => ids.includes(c.id) && c.sfx && c.translated?.trim());
      if (!page || !boxes.length) return setProgress("Render with Codex: choose sound effects that have a translation");
      setProgress(`Rendering ${boxes.length} with Codex...`);
      editMany(boxes.map((c) => c.id), { hold: true });   //그림이 올 때까지 그 상자는 안 그린다 (12-03). codexLetter 가 그림과 함께 뗀다
      void codexLetter([[page, boxes]]).then((n) => { editMany(ids, { hold: undefined }); setView("rendered"); if (n) setProgress(`Rendered ${n} with Codex`); }).catch((e) => { unhold([[page, boxes]]); setProgress(`Render error: ${(e as Error).message}`); });
      return;
    }
    if (!page) return;
    if (!inpaintedImgs[page]) return setProgress("Erase first: press Erase, then Render");   //지운 그림이 없으면 그리지 않는다 (12-03 사용자 결정, Font 만. Codex 는 지우기·그리기를 한 번에 한다)
    //PROCESS 를 안 거친 상자 (12-03, Agent detect 등 마스크 없는 상자): PROCESS 와 같은 단계로 먼저 잰다 = 마스크(RF-DETR)·색·글자 크기 (원문은 다시 안 읽음)
    //→ 효과음 모양(look)을 잰 뒤 그린다 (지운 그림이 없으면 원본으로 잰다). hold(아직 안 그림)를 뗀다
    const fresh = (c: Content) => ({ ...c, font: undefined, art: undefined, hold: undefined });
    const go = async () => {
      let cs = (pageContents[page] ?? []).map((c) => (ids.includes(c.id) ? fresh(c) : c));
      const unread = cs.filter((c) => ids.includes(c.id) && (!c.mask || c.unread) && c.word?.trim());   //마스크 없는 상자(또는 에이전트가 마스크만 칠해 둔 상자) = 아직 안 잰 상자
      if (unread.length) {
        setProgress(`Measuring ${unread.length}...`);
        await prepareModels();
        const got = new Map((await read_boxes(page, unread)).map((c) => [c.id, fresh(c)]));
        cs = cs.map((c) => got.get(c.id) ?? c);
      }
      setPageContents((prev) => ({ ...prev, [page]: (prev[page] ?? []).map((c) => (ids.includes(c.id) ? cs.find((x) => x.id === c.id) ?? c : c)) }));
      await ensureLooks(page, cs, inpaintedImgs[page] ?? page);
      setView("rendered");   //다 그리면 Translated 보기로 (12-03)
      setProgress(`Rendered ${ids.length} with the font from Settings`);
    };
    go().catch((e) => setProgress(`Render error: ${(e as Error).message}`));
  };
  const editMany = useCallback((ids: number[], patch: Partial<Content>) => {
    const page = selectedPage;
    if (page) setPageContents((prev) => ({ ...prev, [page]: (prev[page] ?? []).map((c) => (ids.includes(c.id) ? { ...c, ...patch } : c)) }));
  }, [selectedPage]);
  const editContent = useCallback((id: number, patch: Partial<Content>) => {
    const page = selectedPage;
    if (!page) return;
    setPageContents((prev) => {
      const cs = prev[page] ?? [];
      const g = "sfx" in patch ? cs.find((c) => c.id === id)?.group : undefined;   //Auto/Settings 는 이은 묶음 전체에
      return { ...prev, [page]: cs.map((c) => (c.id === id || (g != null && c.group === g) ? { ...c, ...patch } : c)) };
    });
  }, [selectedPage]);
  //상자별 폰트(c.font)로 지정된 것들도 파일을 받아 둬야 canvas 가 그 폰트로 그린다
  const ensureBoxFonts = (cs: Content[]) =>
    Promise.all([...new Set(cs.flatMap((c) => [c.font, ...Object.values(c.chars ?? {}).map((o) => o.font)]).filter(Boolean))].map((fam) => { const f = fontChoices.find((x) => x.family === fam); return f ? ensureFont(f) : undefined; }));
  //왼쪽 목록에 보여줄 페이지별 글자 상자 수 (detect 전이면 없음)
  const wordCounts = useMemo(
    () => Object.fromEntries(Object.entries(pageContents).map(([p, c]) => [p, c.length])) as Record<string, number>,
    [pageContents]
  );

  const viewLabel: Record<View, string> = { original: "Original", inpainted: "Erased", rendered: "Translated" };
  const isError = progress.startsWith("Error");

  //설명창 (11-30, guide.tsx): 처음 한 번씩만 띄운다. 본 것은 settings.seen 에 적어 파일(settings.json)에도 바로 남긴다 (다른 설정은 그대로 둔다)
  const [guide, setGuide] = useState<GuideId | null>(null);
  const [keysHelp, setKeysHelp] = useState(false);
  const seen = settings.seen ?? [];
  const closeGuide = () => {
    const id = guide;
    if (!id) return;
    const next = [...new Set([...seen, id])];
    if (next.length !== seen.length) {
      setSettings((s) => ({ ...s, seen: next }));
      if (savedText) { const file = { ...JSON.parse(savedText), seen: next }; postSaved(file).then(() => setSavedText(JSON.stringify(file))).catch(() => {}); }
    }
    setGuide(id === "canvas" && !next.includes("text") ? "text" : null);   //번역된 글자 설명 다음은 TEXT 칸 설명
  };
  const settingsLoaded = savedText !== null;   //설정 파일을 읽은 뒤에야 무엇을 봤는지 안다
  const hasFrames = frames.size > 0;
  useEffect(() => {
    if (!settingsLoaded || guide) return;
    if (settingsOpen) { const g = needKey ? "key" : "settings"; if (!seen.includes(g)) setGuide(g); return; }   //SETTINGS 를 눌렀다 / API 키가 필요해 설정 창이 떴다
    if (!seen.includes("start")) return setGuide("start");   //프로젝트에 처음 들어왔다
    if (addingBox) { if (!seen.includes("add")) setGuide("add"); return; }   //＋ 버튼을 처음 눌렀다
    if (shownView === "rendered" && hasFrames && !seen.includes("canvas")) setGuide("canvas");   //번역된 화면이 처음 보인다
  }, [settingsLoaded, guide, settingsOpen, needKey, addingBox, shownView, hasFrames]);

  //단축키 (11-30, shortcuts.ts): 키는 설정의 Shortcuts 탭에서 바꾼다. 입력칸·설정 창·PROCESS 창에서는 안 듣는다
  const keyActions: Record<string, () => void> = {
    prevPage: () => { const i = pages.indexOf(selectedPage!) - 1; if (selectedPage && i >= 0) clickPage(pages[i], false, false); },
    nextPage: () => { const i = pages.indexOf(selectedPage!) + 1; if (selectedPage && i < pages.length) clickPage(pages[i], false, false); },
    scrollUp: () => scrollRef.current?.scrollBy({ top: -160, behavior: "smooth" }),
    scrollDown: () => scrollRef.current?.scrollBy({ top: 160, behavior: "smooth" }),
    fullscreen: toggleFullscreen,
    viewOriginal: () => setView("original"),
    viewErased: () => setView("inpainted"),
    viewTranslated: () => setView("rendered"),
    selectAll: () => setSelected(contents.filter((c) => c.translated).map((c) => c.id)),
    direction: () => contents.filter((c) => selected.includes(c.id)).forEach((c) => { const p = flipPatch(c, frames.get(c.id)); if (p) editContent(c.id, p); }),
    unmove: () => selected.forEach((id) => editContent(id, unmoved(contents.find((c) => c.id === id)))),
    process: () => setProcessDialog(targetPages),
    export: () => void run(handle_export),
    help: () => setKeysHelp(true),
  };
  const keyRef = useRef(keyActions);
  keyRef.current = keyActions;
  const keysOff = settingsOpen || processDialog !== null || gptDialog !== null;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (keysOff || tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      const combo = comboOf(e), act = combo ? actionOf(settings.keys, combo) : undefined;
      if (!act) return;
      e.preventDefault();
      keyRef.current[act]?.();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [settings.keys, keysOff]);

  return (
    <div className="flex h-screen flex-col bg-muted/60 text-foreground">
      {/* 상단 바: 프로젝트 이름, 보기 모드, 작업 버튼 */}
      <header className="flex h-12 shrink-0 items-center gap-2 border-b bg-background px-3">
        <Button variant="ghost" size="sm" onClick={onBack} title="Projects">←</Button>
        <div className="ml-1 flex overflow-hidden rounded-lg border bg-background text-xs">
          {(["original", "inpainted", "rendered"] as const).map((v) => (
            <button
              key={v}
              type="button"
              data-view={v}
              disabled={v === "inpainted" && !hasInpainted}   //지운 그림이 없으면 Erased 로는 못 간다 (12-03)
              className={`px-3 py-1.5 transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${shownView === v ? "bg-primary text-primary-foreground" : "hover:bg-muted"}`}
              onClick={() => setView(v)}
            >
              {viewLabel[v]}
            </button>
          ))}
        </div>

        <div className="ml-auto flex flex-wrap items-center justify-end gap-1.5">
          <RepeatButton pages={pages} selectedPage={selectedPage} onGo={goPage} />
          <span className="mx-1 h-5 w-px bg-border" />
          <SplitButton
            value={action}
            options={ACTIONS}
            onSelect={setAction}
            onRun={() => run(run_action)}
            suffix={targetPages.length > 1 ? ` (${targetPages.length})` : ""}
          />
          <Button variant="secondary" size="sm" data-send-gpt onClick={() => setGptDialog(selectedPage ? [selectedPage] : [])}>Send GPT</Button>
          <Button variant="outline" size="sm" onClick={() => run(handle_export)}>EXPORT</Button>
          <HelpButton ui={settings.ui} t={translator(settings.ui)} onGuide={setGuide} onShortcuts={() => setKeysHelp(true)} />
        </div>
      </header>
      <div className="flex min-h-0 flex-1">
        {/* 접힌 PAGES: 얇은 띠 + 펼치기 */}
        {!leftOpen && (
          <button
            className="flex w-7 shrink-0 flex-col items-center gap-2 border-r bg-background pt-2 text-muted-foreground hover:bg-muted"
            onClick={() => setLeftOpen(true)}
            title="Expand PAGES"
          >
            <span className="text-[10px]">▶</span>
            <span className="text-[10px] [writing-mode:vertical-rl]">PAGES</span>
          </button>
        )}

        <Group className="flex min-h-0 flex-1">
          {/* 왼쪽: 페이지 목록 */}
          {leftOpen && (
            <Panel defaultSize="14%" minSize="10%" className="flex flex-col border-r bg-background">
              <div className="flex h-9 shrink-0 items-center gap-2 border-b px-3 text-[11px] font-semibold tracking-wide text-muted-foreground">
                <span>PAGES</span>
                <span className="rounded-full bg-muted px-2 py-0.5 text-[10px]">{pages.length}</span>
                {selectedPages.length > 1 && <span className="text-[10px] text-accent-foreground">{selectedPages.length} selected</span>}
                <button className="ml-auto rounded px-1 text-[10px] hover:bg-muted" onClick={() => setLeftOpen(false)} title="Collapse">◀</button>
              </div>
              <PageList pages={pages} counts={wordCounts} selectedPage={selectedPage} selectedPages={selectedPages} onClick={clickPage} />
            </Panel>
          )}
          {leftOpen && <Separator className="w-px bg-border transition-colors hover:bg-primary/50" />}

          {/* 가운데: 페이지 */}
          <Panel className="min-w-0 overflow-hidden">
           <div ref={stageRef} className="relative h-full">
           <div ref={scrollRef} className={`relative h-full overflow-auto ${fullscreen ? "bg-black" : "bg-muted/60"} ${hand ? "cursor-grab [&_*]:!cursor-grab" : ""}`}
             onPointerDownCapture={onPanDown} onPointerMove={onPanMove} onPointerUp={onPanUp} onPointerCancel={onPanUp}>
            {/* 위 가운데 떠 있는 보기 버튼: 전체화면 / 한 화면에 맞춤 / 폭에 맞춤 */}
            <div className="sticky left-0 top-2 z-10 flex justify-center">
              <div className="flex overflow-hidden rounded-lg border bg-background/90 text-xs shadow-sm backdrop-blur">
                <button className={`px-2.5 py-1 hover:bg-muted ${fullscreen ? "bg-primary text-primary-foreground" : ""}`} onClick={toggleFullscreen} title="Fullscreen">⛶</button>
                <button className={`border-l px-2.5 py-1 hover:bg-muted ${fit === "page" ? "bg-primary text-primary-foreground" : ""}`} onClick={() => setFit("page")} title="Fit page">↔ fit</button>
                <button className={`border-l px-2.5 py-1 hover:bg-muted ${fit === "width" ? "bg-primary text-primary-foreground" : ""}`} onClick={() => setFit("width")} title="Fit width">↕ fit</button>
                <button className="border-l px-2.5 py-1 hover:bg-muted disabled:opacity-40" disabled={pageIndex <= 0} onClick={() => stepPage(-1)} title="Previous page (←)">‹ prev</button>
                <button className="border-l px-2.5 py-1 hover:bg-muted disabled:opacity-40" disabled={pageIndex < 0 || pageIndex >= pages.length - 1} onClick={() => stepPage(1)} title="Next page (→)">next ›</button>
              </div>
            </div>
            {/* 흰 카드는 그림 크기를 그대로 따라간다 (카드에 높이 제한을 주면 그림만 삐져나옴). 그림 최대 높이 = 화면 - 상단바/하단줄/여백/카드 패딩 */}
            {/* 그림이 칸보다 커도(확대) 왼쪽 끝까지 스크롤되게 가운데 맞춤은 카드의 mx-auto 로 한다 */}
            <div className={`flex px-8 pb-8 pt-4 ${fit === "page" ? "h-[calc(100%-2.25rem)] items-center" : "min-h-full items-start"}`}>
              <div className={`mx-auto inline-block rounded-md p-2 ${fit === "zoom" ? "shrink-0" : "max-w-full"}${fullscreen ? "bg-black" : "bg-background shadow-[0_8px_30px_rgba(0,0,0,0.12)] ring-1 ring-black/5"}`}>
                <div ref={viewRef} className="relative inline-block overflow-visible">
                  <canvas
                    ref={canvasRef}
                    className={`block rounded-sm ${
                      fit === "page" ? `h-auto w-auto max-w-full ${fullscreen ? "max-h-[calc(100vh-5.5rem)]" : "max-h-[calc(100vh-10.5rem)]"}` : fit === "width" ? "h-auto max-w-full" : "max-w-none"
                    }`}
                    style={fit === "zoom" && imgSize[0] ? { width: imgSize[0] * zoom, height: "auto" } : undefined}
                  />
                  {imgSize[0] > 0 && !addingBox && shownView === "rendered" && frames.size > 0 && (() => {
                    //번역 글자를 눌러 고른다(TEXT 목록과 같은 선택). 끌면 옮긴다 (11-27)
                    const pad = imgSize[0] / 250;
                    const drags = { onPointerMove: onTextMove, onPointerUp: onTextUp, onPointerCancel: onTextUp };
                    //작은 글자가 큰 글자에 가려 못 누르는 일이 없게 큰 것부터 깐다
                    return (
                      <svg className="pointer-events-none absolute inset-0 z-20 h-full w-full touch-none overflow-visible" viewBox={`0 0 ${imgSize[0]} ${imgSize[1]}`} preserveAspectRatio="none">
                        {[...frames].sort((a, b) => b[1].w * b[1].h - a[1].w * a[1].h).map(([id, f]) => {
                          const sel = selected.includes(id), d = textDrag?.id === id ? textDrag : null;
                          return (
                            <g key={id} transform={`translate(${f.cx + (d?.dx ?? 0)} ${f.cy + (d?.dy ?? 0)}) rotate(${f.angle})`}>
                              <rect data-text={id} className={`pointer-events-auto cursor-move ${sel && selected.length > 1 ? "stroke-blue-500" : sel ? "stroke-transparent" : "stroke-transparent hover:stroke-blue-300"}`} x={f.x - pad} y={f.y - pad} width={f.w + 2 * pad} height={f.h + 2 * pad} fill="transparent" strokeWidth={2} strokeDasharray={sel ? undefined : "5 4"} vectorEffect="non-scaling-stroke"
                                onPointerDown={(e) => startTextDrag(e, id)} {...drags} />
                            </g>
                          );
                        })}
                        {selected.length === 1 && frames.has(selected[0]) && (() => {   //고른 글자 하나: 글자 자리와 손잡이 8개 (끌면 자리 크기가 바뀐다) + 위에 회전 손잡이
                          const id = selected[0], b = boxOf(id), d = boxDrag?.id === id ? boxDrag : null;
                          if (!b || textDrag?.id === id) return null;
                          const r = d ? d.rect : b.rect, ang = d ? d.ang : b.ang, px = d ? d.px : (r[0] + r[2]) / 2, py = d ? d.py : (r[1] + r[3]) / 2;
                          const k = imgSize[0] / 140, mx = (r[0] + r[2]) / 2, my = (r[1] + r[3]) / 2, ry = r[1] - 3 * k;
                          const hs: [string, number, number, string][] = [["nw", r[0], r[1], "nwse-resize"], ["n", mx, r[1], "ns-resize"], ["ne", r[2], r[1], "nesw-resize"], ["w", r[0], my, "ew-resize"], ["e", r[2], my, "ew-resize"], ["sw", r[0], r[3], "nesw-resize"], ["s", mx, r[3], "ns-resize"], ["se", r[2], r[3], "nwse-resize"]];
                          const ev = { onPointerMove: onBoxMove, onPointerUp: onBoxUp, onPointerCancel: onBoxUp };
                          return (
                            <g data-box-handles transform={`rotate(${ang} ${px} ${py})`}>
                              <rect data-boxfor={id} x={r[0]} y={r[1]} width={r[2] - r[0]} height={r[3] - r[1]} fill="none" className="stroke-blue-500" strokeWidth={1.5} strokeDasharray="6 4" vectorEffect="non-scaling-stroke" />
                              <line x1={mx} y1={r[1]} x2={mx} y2={ry} className="stroke-blue-500" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
                              <circle data-handle="rot" data-boxfor={id} cx={mx} cy={ry} r={k * 0.6} className="pointer-events-auto fill-white stroke-blue-500" style={{ cursor: "grab" }} strokeWidth={1.5} vectorEffect="non-scaling-stroke"
                                onPointerDown={(e) => startBoxDrag(e, id, "rot", b.rect, b.ang)} {...ev} />
                              {hs.map(([h, x, y, cur]) => (
                                <rect key={h} data-handle={h} data-boxfor={id} className="pointer-events-auto fill-white stroke-blue-500" style={{ cursor: cur }} x={x - k / 2} y={y - k / 2} width={k} height={k} strokeWidth={1.5} vectorEffect="non-scaling-stroke"
                                  onPointerDown={(e) => startBoxDrag(e, id, h, b.rect, b.ang)} {...ev} />
                              ))}
                            </g>
                          );
                        })()}
                      </svg>
                    );
                  })()}
                  {/* 탐지 상자 보기 (12-03, 눈 버튼 옆 상자 버튼): 이 쪽의 탐지 상자를 모두 주황 테두리와 번호로. 누를 수는 없다 */}
                  {imgSize[0] > 0 && showOpen && showKind.box && (
                    <svg data-shown-boxes className="pointer-events-none absolute inset-0 z-10 h-full w-full overflow-visible" viewBox={`0 0 ${imgSize[0]} ${imgSize[1]}`} preserveAspectRatio="none">
                      {(curContents ?? []).map((c) => (
                        <g key={c.id} data-shown-box={c.id} transform={rotOf(c)}>
                          <rect x={c.pos[0]} y={c.pos[1]} width={c.pos[2] - c.pos[0]} height={c.pos[3] - c.pos[1]} fill="none" stroke="#f97316" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
                          {boxNo(c, "#f97316")}
                        </g>
                      ))}
                    </svg>
                  )}
                  {/* 마스크 보기 (12-09, 눈 버튼 옆 마스크 버튼): 이 쪽 상자의 글자 마스크를 분홍으로 얹는다. 마스크 그림(흰색 = 글자)을 SVG 마스크로 쓴다 */}
                  {imgSize[0] > 0 && showOpen && showKind.mask && (
                    <svg data-shown-masks className="pointer-events-none absolute inset-0 z-10 h-full w-full" viewBox={`0 0 ${imgSize[0]} ${imgSize[1]}`} preserveAspectRatio="none">
                      {(curContents ?? []).filter((c) => c.mask && c.mask_area).map((c) => {
                        const [x, y, w, h] = [c.mask_area![0], c.mask_area![1], c.mask_area![2] - c.mask_area![0], c.mask_area![3] - c.mask_area![1]];
                        return (
                          <g key={c.id} data-shown-mask={c.id}>
                            <mask id={`shown-mask-${c.id}`} maskUnits="userSpaceOnUse" x={x} y={y} width={w} height={h}>
                              <image href={`data:image/png;base64,${c.mask}`} x={x} y={y} width={w} height={h} preserveAspectRatio="none" />
                            </mask>
                            <rect x={x} y={y} width={w} height={h} fill="#ff00ff" fillOpacity={0.6} mask={`url(#shown-mask-${c.id})`} />
                          </g>
                        );
                      })}
                    </svg>
                  )}
                  {imgSize[0] > 0 && (curContents ?? []).some((c) => c.user && !c.word && !c.translated) && (
                    <svg className="pointer-events-none absolute inset-0 z-20 h-full w-full overflow-visible" viewBox={`0 0 ${imgSize[0]} ${imgSize[1]}`} preserveAspectRatio="none">
                      {(curContents ?? []).filter((c) => c.user && !c.word && !c.translated).map((c) => (
                        <g key={c.id} transform={rotOf(c)}>
                          <rect x={c.pos[0]} y={c.pos[1]} width={c.pos[2] - c.pos[0]} height={c.pos[3] - c.pos[1]} fill="rgba(59,130,246,0.12)" stroke="#3b82f6" strokeWidth={2} strokeDasharray="6 4" vectorEffect="non-scaling-stroke" />
                          {boxNo(c, "#3b82f6")}
                        </g>
                      ))}
                    </svg>
                  )}
                  {/* 그림 위 상자 누르기 (12-03): 글자가 그려지지 않은 상자(원본·지운 그림 보기, 직접 그린 상자, 아직 안 그린 상자)를 눌러 고른다. Ctrl+클릭 = 넣거나 빼기. 작은 상자를 위에 깐다 */}
                  {imgSize[0] > 0 && !addingBox && !hand && (() => {
                    const cs = (curContents ?? []).filter((c) => !(shownView === "rendered" && frames.has(c.id)) && !(selected.length === 1 && selected[0] === c.id));
                    const area = (c: Content) => (c.pos[2] - c.pos[0]) * (c.pos[3] - c.pos[1]);
                    return cs.length > 0 && (
                      <svg data-box-hits className="pointer-events-none absolute inset-0 z-20 h-full w-full overflow-visible" viewBox={`0 0 ${imgSize[0]} ${imgSize[1]}`} preserveAspectRatio="none">
                        {[...cs].sort((a, b) => area(b) - area(a)).map((c) => (
                          <rect key={c.id} data-box-hit={c.id} transform={rotOf(c)} x={c.pos[0]} y={c.pos[1]} width={c.pos[2] - c.pos[0]} height={c.pos[3] - c.pos[1]} fill="transparent"
                            className="pointer-events-auto cursor-pointer stroke-transparent hover:stroke-orange-400" strokeWidth={2} strokeDasharray="5 4" vectorEffect="non-scaling-stroke"
                            onPointerDown={(e) => { if (e.button !== 0) return; e.stopPropagation(); pick(c.id, e.ctrlKey || e.metaKey); }} />
                        ))}
                      </svg>
                    );
                  })()}
                  {/* TEXT 칸에서 고른 상자 (12-02): 번역 글자가 안 그려진 상자(번역 전, 원본·지운 그림 보기)도 그림 위에 상자 자리를 보여 준다. 하나만 골랐으면 끌어서 옮기고 손잡이로 크기를 바꾼다 */}
                  {imgSize[0] > 0 && !addingBox && (() => {
                    const shown = (curContents ?? []).filter((c) => selected.includes(c.id) && !(shownView === "rendered" && frames.has(c.id)));
                    const one = shown.length === 1 && selected.length === 1, k = imgSize[0] / 140;
                    const ev = { onPointerMove: onPosMove, onPointerUp: onPosUp, onPointerCancel: onPosUp };
                    return shown.length > 0 && (
                      <svg data-selected-boxes className="pointer-events-none absolute inset-0 z-20 h-full w-full touch-none overflow-visible" viewBox={`0 0 ${imgSize[0]} ${imgSize[1]}`} preserveAspectRatio="none">
                        {shown.map((c) => {
                          const r = posDrag?.id === c.id ? posDrag.rect : c.pos, deg = posDrag?.id === c.id ? posDrag.deg : c.pos_rot ?? 0, mx = (r[0] + r[2]) / 2, my = (r[1] + r[3]) / 2;
                          const hs: [string, number, number, string][] = [["nw", r[0], r[1], "nwse-resize"], ["n", mx, r[1], "ns-resize"], ["ne", r[2], r[1], "nesw-resize"], ["w", r[0], my, "ew-resize"], ["e", r[2], my, "ew-resize"], ["sw", r[0], r[3], "nesw-resize"], ["s", mx, r[3], "ns-resize"], ["se", r[2], r[3], "nwse-resize"]];
                          return (
                            <g key={c.id} data-posbox={c.id} data-posrot={deg} transform={deg ? `rotate(${deg} ${mx} ${my})` : undefined}>
                              <rect x={r[0]} y={r[1]} width={r[2] - r[0]} height={r[3] - r[1]} fill="rgba(249,115,22,0.12)" stroke="#f97316" strokeWidth={2} vectorEffect="non-scaling-stroke"
                                className={one ? "pointer-events-auto cursor-move" : ""} onPointerDown={one ? (e) => startPosDrag(e, c.id, "move", c.pos, c.pos_rot ?? 0) : undefined} {...(one ? ev : {})} />
                              {boxNo({ ...c, pos: r }, "#f97316")}
                              {/* 돌리기 손잡이 (12-03): 상자 위 가운데의 둥근 점. 번역 글자 자리를 돌리는 손잡이와 같은 모양 */}
                              {one && <line x1={mx} y1={r[1]} x2={mx} y2={r[1] - 2.6 * k} stroke="#f97316" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />}
                              {one && <circle data-posrotate className="pointer-events-auto fill-white" style={{ cursor: "grab" }} cx={mx} cy={r[1] - 2.6 * k} r={k * 0.65} stroke="#f97316" strokeWidth={1.5} vectorEffect="non-scaling-stroke"
                                onPointerDown={(e) => startPosDrag(e, c.id, "rot", c.pos, c.pos_rot ?? 0)} {...ev} />}
                              {one && hs.map(([h, x, y, cur]) => (
                                <rect key={h} data-poshandle={h} className="pointer-events-auto fill-white" stroke="#f97316" style={{ cursor: cur }} x={x - k / 2} y={y - k / 2} width={k} height={k} strokeWidth={1.5} vectorEffect="non-scaling-stroke"
                                  onPointerDown={(e) => startPosDrag(e, c.id, h, c.pos, c.pos_rot ?? 0)} {...ev} />
                              ))}
                            </g>
                          );
                        })}
                      </svg>
                    );
                  })()}
                  {/* Agent detect (12-02): 고른 상자들의 오른쪽 위 옆에 뜨는 버튼. 누르면 CHAT 의 에이전트가 그 상자의 글을 읽어 원문·번역을 채운다 */}
                  {imgSize[0] > 0 && !posDrag && (() => {
                    const cs = (curContents ?? []).filter((c) => selected.includes(c.id) && !c.translated?.trim());   //번역문이 빈 상자만 (12-03, 사용자 결정): 이미 번역된 상자에는 안 뜬다
                    if (!cs.length) return null;
                    const x = Math.max(...cs.map((c) => c.pos[2])), y = Math.min(...cs.map((c) => c.pos[1]));
                    //톱니바퀴 = 누가 할지(Claude Code / Codex) · 모델 · 생각 수준. CHAT 톱니바퀴와 같은 설정
                    return (
                      <span className="absolute z-40 flex items-start whitespace-nowrap" style={{ left: `${(x / imgSize[0]) * 100}%`, top: `${(y / imgSize[1]) * 100}%`, transform: "translate(6px, 0)" }}
                        onPointerDown={(e) => e.stopPropagation()} onClick={(e) => e.stopPropagation()}>
                        <button type="button" data-agent-detect className="rounded-l-full border border-primary bg-background py-0.5 pl-2 pr-1.5 text-[11px] font-medium text-primary shadow hover:bg-primary hover:text-primary-foreground"
                          onClick={() => agentDetect(pageIndex + 1, cs.map((c) => c.id))}>
                          {translator(settings.ui)("Agent detect")}
                        </button>
                        <button type="button" data-agent-gear className="flex h-[22px] items-center rounded-r-full border border-l-0 border-primary bg-background pl-1 pr-1.5 text-primary shadow hover:bg-muted"
                          onClick={() => setAgentMenu(!agentMenu)} title={`${settings.chatWith === "codex" ? "Codex" : "Claude Code"} · ${(settings.chatWith === "codex" ? settings.chatCodexModel : settings.chatModel) || "default"} · ${settings.chatEffort}`}>
                          <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><circle cx="12" cy="12" r="3.4" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1l2.1-2.1M17 7l2.1-2.1" /></svg>
                        </button>
                        {agentMenu && (
                          <span data-agent-menu className="absolute left-0 top-7 flex w-44 flex-col gap-1.5 rounded-lg border bg-background p-2 shadow-md">
                            <AgentPicks set={settings} onSet={saveNow} />
                          </span>
                        )}
                      </span>
                    );
                  })()}
                  {imgSize[0] > 0 && (addingBox || shownView !== "rendered") && (curContents ?? []).some((c) => c.group != null) && (() => {
                    //이은 상자: 위 가운데 점끼리 점선으로 잇고, 상자 위에 순서 번호
                    const r = imgSize[0] / 110;
                    const dot = (c: Content) => [(c.pos[0] + c.pos[2]) / 2, c.pos[1]] as const;
                    const groups = new Map<number, Content[]>();
                    for (const c of curContents ?? []) if (c.group != null) groups.set(c.group, [...(groups.get(c.group) ?? []), c]);
                    return (
                      <svg className="pointer-events-none absolute inset-0 z-[25] h-full w-full overflow-visible" viewBox={`0 0 ${imgSize[0]} ${imgSize[1]}`} preserveAspectRatio="none">
                        {[...groups.values()].map((g) => {
                          const s = [...g].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
                          return (
                            <g key={s[0].id}>
                              {s.slice(1).map((c, i) => linkDrag?.detach === c.id ? null : <line key={c.id} x1={dot(s[i])[0]} y1={dot(s[i])[1]} x2={dot(c)[0]} y2={dot(c)[1]} stroke="#f97316" strokeWidth={3} strokeDasharray="8 6" vectorEffect="non-scaling-stroke" />)}
                              {s.map((c) => (
                                <g key={c.id}>
                                  <rect x={c.pos[0]} y={c.pos[1]} width={c.pos[2] - c.pos[0]} height={c.pos[3] - c.pos[1]} fill="none" stroke="#f97316" strokeWidth={2} vectorEffect="non-scaling-stroke" />
                                  <circle cx={dot(c)[0]} cy={dot(c)[1] - r * 2.2} r={r * 1.4} fill="#f97316" />
                                  <text x={dot(c)[0]} y={dot(c)[1] - r * 2.2} fill="#fff" fontSize={r * 1.9} fontWeight={700} textAnchor="middle" dominantBaseline="central">{c.order}</text>
                                </g>
                              ))}
                            </g>
                          );
                        })}
                      </svg>
                    );
                  })()}
                  {addingBox && addTool === "link" && imgSize[0] > 0 && (() => {
                    const r = imgSize[0] / 110;
                    const start = (e: React.PointerEvent, from: number, detach?: number) => {
                      if (e.button !== 0) return;
                      e.stopPropagation();
                      (e.currentTarget.closest("[data-link-layer]") as Element).setPointerCapture(e.pointerId);
                      const [x, y] = toImg(e);
                      setLinkDrag({ from, detach, x, y });
                    };
                    const cs = curContents ?? [];
                    const pairs = [...new Set(cs.map((c) => c.group).filter((g) => g != null))].flatMap((g) => {
                      const s = cs.filter((c) => c.group === g).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
                      return s.slice(1).map((c, i) => [s[i], c] as const);
                    });
                    const from = linkDrag && cs.find((c) => c.id === linkDrag.from);
                    return (
                      <div data-link-layer className="absolute inset-0 z-30 touch-none" onPointerMove={onLinkMove} onPointerUp={onLinkUp} onPointerCancel={onLinkUp}>
                        <svg className="pointer-events-none h-full w-full overflow-visible" viewBox={`0 0 ${imgSize[0]} ${imgSize[1]}`} preserveAspectRatio="none">
                          {cs.filter((c) => c.group == null).map((c) => <rect key={c.id} x={c.pos[0]} y={c.pos[1]} width={c.pos[2] - c.pos[0]} height={c.pos[3] - c.pos[1]} fill="rgba(59,130,246,0.08)" stroke="#3b82f6" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />)}
                          {/* 연결선: 굵은 투명 선이 잡는 자리. 끌어서 다른 점에 놓으면 다시 잇고 빈 곳에 놓으면 끊긴다 */}
                          {pairs.map(([a, b]) => linkDrag?.detach === b.id ? null : (
                            <line key={b.id} className="pointer-events-auto cursor-grab" x1={linkDot(a)[0]} y1={linkDot(a)[1]} x2={linkDot(b)[0]} y2={linkDot(b)[1]} stroke="transparent" strokeWidth={16} vectorEffect="non-scaling-stroke" onPointerDown={(e) => start(e, a.id, b.id)} />
                          ))}
                          {cs.map((c) => (
                            <circle key={c.id} className="pointer-events-auto cursor-crosshair" cx={linkDot(c)[0]} cy={linkDot(c)[1]} r={r} fill={linkDrag?.from === c.id ? "#f97316" : "#fff"} stroke="#3b82f6" strokeWidth={3} vectorEffect="non-scaling-stroke"
                              onPointerDown={(e) => start(e, c.id)} onContextMenu={(e) => { e.preventDefault(); unlinkDot(c.id); }} />
                          ))}
                          {from && <line x1={linkDot(from)[0]} y1={linkDot(from)[1]} x2={linkDrag!.x} y2={linkDrag!.y} stroke="#f97316" strokeWidth={3} strokeDasharray="8 6" vectorEffect="non-scaling-stroke" />}
                        </svg>
                      </div>
                    );
                  })()}
                  {/* 검열 붓으로 가린 자리 (12-03): 반투명 검은 칸. 화면에만 보이고 내보내기에는 안 들어간다 */}
                  {selectedPage && censorImgs[selectedPage] && <img data-censor-layer src={censorImgs[selectedPage]} alt="" className="pointer-events-none absolute inset-0 z-20 h-full w-full opacity-50" />}
                  {addingBox && addTool !== "link" && imgSize[0] > 0 && (
                    <div className={`absolute inset-0 z-30 touch-none ${addTool === "trash" ? "cursor-pointer" : "cursor-crosshair"}`} onPointerDown={onAddDown} onPointerMove={onAddMove} onPointerUp={onAddUp} onPointerCancel={onAddUp}>
                      <svg className="pointer-events-none h-full w-full overflow-visible" viewBox={`0 0 ${imgSize[0]} ${imgSize[1]}`} preserveAspectRatio="none">
                        {addTool === "trash" && (curContents ?? []).map((c) => (
                          <rect key={c.id} x={c.pos[0]} y={c.pos[1]} width={c.pos[2] - c.pos[0]} height={c.pos[3] - c.pos[1]} fill="rgba(239,68,68,0.10)" stroke="#ef4444" strokeWidth={2} vectorEffect="non-scaling-stroke" />
                        ))}
                        {addRect && <rect x={addRect[0]} y={addRect[1]} width={addRect[2] - addRect[0]} height={addRect[3] - addRect[1]} fill="rgba(59,130,246,0.15)" stroke="#3b82f6" strokeWidth={2} strokeDasharray="6 4" vectorEffect="non-scaling-stroke" />}
                        {penPath.length > 0 && <polyline points={(penPath.length > 1 ? penPath : [penPath[0], penPath[0]]).map((q) => q.join(",")).join(" ")} fill="none" stroke={addTool === "censor" ? (censorHide ? "rgba(0,0,0,0.45)" : "rgba(255,255,255,0.6)") : "rgba(239,68,68,0.45)"} strokeWidth={brush} strokeLinecap="round" strokeLinejoin="round" />}
                      </svg>
                    </div>
                  )}
                </div>
              </div>
            </div>
           </div>
           {/* 도구 줄 (12-02, 그림 칸 왼쪽): 고르기 · 손바닥 · 영역 추가 · 휴지통 · 잇기 · 지우기 붓 | 이 쪽을 원본 그림으로 되돌리기(누르면 바로 하는 일) | 도구 줄 숨기기 */}
           {!toolsOpen && (
             <button type="button" data-tools-show className="absolute left-3 top-3 z-20 flex h-8 w-8 items-center justify-center rounded-lg border bg-background/90 text-xs shadow-sm backdrop-blur hover:bg-muted" onClick={() => setToolsOpen(true)} title="Show tools">›</button>
           )}
           <div data-tools className={`absolute left-3 top-3 z-20 items-start gap-1.5 ${toolsOpen ? "flex" : "hidden"}`}>
             <div className="flex flex-col gap-1 rounded-lg border bg-background/90 p-1 shadow-sm backdrop-blur">
               {([
                 ["select", "Select", <path key="s" d="M5 3l14 8-6 2-2 6z" />],
                 ["hand", "Hand: drag to move the picture", <g key="h"><path d="M8 13V5.5a1.5 1.5 0 0 1 3 0V12" /><path d="M11 11.5v-7a1.5 1.5 0 0 1 3 0V12" /><path d="M14 11.5V6a1.5 1.5 0 0 1 3 0v8" /><path d="M17 9.5a1.5 1.5 0 0 1 3 0V15a6 6 0 0 1-6 6h-2a6 6 0 0 1-5-2.7L4.3 14a1.5 1.5 0 0 1 2.5-1.6L8 14" /></g>],
                 ["rect", "Add detection area", <rect key="r" x="4" y="5" width="16" height="14" rx="1.5" strokeDasharray="4 2.5" />],
                 ["trash", "Trash: click a box to remove it and put the original picture back", <g key="t"><path d="M3 6h18" /><path d="M8 6V4h8v2" /><path d="M19 6l-1 14H6L5 6" /><path d="M10 11v6M14 11v6" /></g>],
                 ["link", "Link detection areas", <g key="l"><path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7" /><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7" /></g>],
                 ["brush", "Erase brush: paint over anything to erase it", <g key="b"><path d="M9.06 11.9l8.07-8.06a2.85 2.85 0 1 1 4.03 4.03l-8.06 8.08" /><path d="M7.07 14.94c-1.66 0-3 1.35-3 3.02 0 1.33-2.5 1.52-2 2.02 1.08 1.1 2.49 2.02 4 2.02 2.2 0 4-1.8 4-4.04a3.01 3.01 0 0 0-3-3.02z" /></g>],
                 ["censor", "Censor brush: paint parts that must not be sent to Claude Code or Codex. They are hidden when sending and the original is put back after", <g key="c"><path d="M9.9 4.24A9 9 0 0 1 12 4c7 0 10 8 10 8a13 13 0 0 1-1.67 2.68" /><path d="M6.61 6.61A13.5 13.5 0 0 0 2 12s3 8 10 8a9.7 9.7 0 0 0 5.39-1.61" /><path d="M9.88 9.88a3 3 0 1 0 4.24 4.24" /><path d="M2 2l20 20" /></g>],
               ] as const).map(([tool, tip, icon]) => {
                 const on = tool === "select" ? !hand && !addingBox : tool === "hand" ? hand : addingBox && addTool === tool;
                 return (
                   <button key={tool} type="button" data-tool={tool} className={`flex h-8 w-8 items-center justify-center rounded-md transition-colors ${on ? "bg-primary text-primary-foreground" : "hover:bg-muted"}`} title={tip}
                     onClick={() => { setHand(tool === "hand"); setAddingBox(tool !== "select" && tool !== "hand"); if (tool !== "select" && tool !== "hand") setAddTool(tool); }}>
                     <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">{icon}</svg>
                   </button>
                 );
               })}
               <div className="mx-1 my-0.5 border-t" />
               <button type="button" data-tool="clear" className="flex h-8 w-8 items-center justify-center rounded-md transition-colors hover:bg-muted" onClick={clearBoxes} title="Reset this page to the original image">
                 <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 12a9 9 0 1 0 3-6.7L3 8" /><path d="M3 3v5h5" /></svg>
               </button>
               <div className="mx-1 my-0.5 border-t" />
               <button type="button" data-tools-hide className="flex h-7 w-8 items-center justify-center rounded-md text-xs transition-colors hover:bg-muted" onClick={() => setToolsOpen(false)} title="Hide tools">‹</button>
             </div>
             {addingBox && addTool === "censor" && (
               <div className="flex flex-col items-start gap-1">
               <label data-censor-bar className="flex h-8 items-center gap-1 rounded-lg border bg-background/90 px-2 text-xs text-muted-foreground shadow-sm backdrop-blur" title="Brush size (image px)">
                 <input type="range" min={4} max={200} value={brush} onChange={(e) => setBrush(Number(e.target.value))} className="w-20" />
                 <span className="w-7 tabular-nums">{brush}</span>
                 {/* 가리기 / 걷어 내기 (12-03) */}
                 <select data-censor-mode className="ml-1 h-6 rounded border bg-background px-1 text-xs text-foreground" value={censorHide ? "hide" : "show"} onChange={(e) => setCensorHide(e.target.value === "hide")}>
                   <option value="hide">Hide</option>
                   <option value="show">Unhide</option>
                 </select>
               </label>
               {/* 이 쪽의 가린 자리 모두 걷어 내기 (12-03) */}
               <button type="button" data-censor-clear disabled={!selectedPage || !censorImgs[selectedPage]} onClick={() => selectedPage && void censorClear(selectedPage)}
                 className="h-7 rounded-lg border bg-background/90 px-3 text-xs shadow-sm backdrop-blur hover:bg-muted disabled:opacity-40" title="Remove all hidden parts on this page">Clear</button>
               </div>
             )}
             {addingBox && addTool === "brush" && (
               <label className="flex h-8 items-center gap-1 rounded-lg border bg-background/90 px-2 text-xs text-muted-foreground shadow-sm backdrop-blur" title="Brush size (image px)">
                 <input type="range" min={4} max={200} value={brush} onChange={(e) => setBrush(Number(e.target.value))} className="w-20" />
                 <span className="w-7 tabular-nums">{brush}</span>
                 {/* 붓으로 지울 모델 (12-03, 설정과 따로) */}
                 <select data-brush-with className="ml-1 h-6 rounded border bg-background px-1 text-xs text-foreground" value={settings.brushWith} onChange={(e) => saveNow({ brushWith: e.target.value as "lama" | "flux" })} title="Brush erase model">
                   <option value="lama">LaMa</option>
                   <option value="flux">FLUX</option>
                 </select>
               </label>
             )}
           </div>
           {/* 보기 버튼 (12-03 · 12-09, 그림 칸 오른쪽 위 = TEXT 탭 바로 왼쪽): 눈을 누르면 그 아래에 상자 · 마스크 버튼이 뜬다. 처음엔 둘 다 꺼짐(빗금), 누르면 이 쪽의 탐지 상자 · 글자 마스크를 보인다 */}
           <div className="absolute right-3 top-2 z-20 flex flex-col gap-1">
             <button type="button" data-show-boxes-button className={`flex h-8 w-8 items-center justify-center rounded-lg border shadow-sm backdrop-blur hover:bg-muted ${showOpen ? "bg-primary text-primary-foreground hover:bg-primary/90" : "bg-background/90"}`}
               onClick={() => setShowOpen(!showOpen)} title={translator(settings.ui)("Show boxes / masks")}>
               <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                 <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" />
                 {!showOpen && <path d="M4 4l16 16" />}
               </svg>
             </button>
             {showOpen && ((["box", "mask"] as const).map((k) => (
               <button key={k} type="button" data-show-kind={k} data-on={showKind[k] ? "1" : "0"} className={`flex h-8 w-8 items-center justify-center rounded-lg border shadow-sm backdrop-blur hover:bg-muted ${showKind[k] ? "bg-primary text-primary-foreground hover:bg-primary/90" : "bg-background/90"}`}
                 onClick={() => setShowKind({ ...showKind, [k]: !showKind[k] })} title={translator(settings.ui)(k === "box" ? (showKind.box ? "Hide detection boxes" : "Show detection boxes") : showKind.mask ? "Hide masks" : "Show masks")}>
                 <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                   {k === "box" ? <rect x="4" y="5" width="16" height="14" rx="1" /> : <path d="M7 6h10v4h-3v9h-4v-9H7z" fill="currentColor" fillOpacity="0.45" />}
                   {!showKind[k] && <path d="M4 4l16 16" />}
                 </svg>
               </button>
             )))}
           </div>
           {/* 보기 조절 (12-02, 그림 칸 오른쪽 아래): 지금 배율. 누르면 − · + 가 뜬다. Ctrl+휠 = 확대·축소, Ctrl+0 = 화면 맞춤. 맞춤 방식 목록은 넣었다가 뺐다 */}
           <div data-view-control className="absolute bottom-5 right-5 z-20 text-xs">
             {viewMenu && (
               <div data-view-menu className="absolute bottom-9 right-0 flex w-32 items-center overflow-hidden rounded-lg border bg-background shadow-md">
                 {/* − 배율 + : 누를 때마다 10% 씩 줄이고 키운다 (창은 열어 둔다) */}
                 <button type="button" data-view-minus className="h-8 w-9 text-base hover:bg-muted disabled:opacity-40" disabled={shownScale <= 0.1} onClick={() => zoomStep(-1)}>−</button>
                 <span className="flex-1 text-center tabular-nums">{Math.round(shownScale * 100)}%</span>
                 <button type="button" data-view-plus className="h-8 w-9 text-base hover:bg-muted disabled:opacity-40" disabled={shownScale >= 8} onClick={() => zoomStep(1)}>+</button>
               </div>
             )}
             <button type="button" data-view-button className="flex h-8 items-center gap-1.5 rounded-lg border bg-background/90 px-2 shadow-sm backdrop-blur hover:bg-muted" onClick={() => setViewMenu(!viewMenu)} title={translator(settings.ui)("View")}>
               <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M4 7h10M18 7h2M4 17h2M10 17h10" /><circle cx="16" cy="7" r="2" /><circle cx="8" cy="17" r="2" /></svg>
               <span className="tabular-nums">{Math.round(shownScale * 100)}%</span>
             </button>
           </div>
           </div>
          </Panel>

          {rightOpen && <Separator className="w-px bg-border transition-colors hover:bg-primary/50" />}
          {/* 오른쪽: 글자 목록 + 설정 */}
          {rightOpen && (
            <Panel defaultSize="20%" minSize="14%" className="flex flex-col border-l bg-background">
              <Chat hidden={rightTab !== "chat"} project={name} page={pageIndex + 1} selected={selected} source={settings.source} target={settings.target} ocr={settings.ocr}
                set={settings} onSet={saveNow} onStart={chatStart} onTool={chatTool} onEnd={chatEnd} onStatus={setProgress} t={translator(settings.ui)} onText={() => setRightTab("text")} onCollapse={() => setRightOpen(false)} ask={chatAsk} />
              <div className={`min-h-0 flex-1 overflow-y-auto ${rightTab === "chat" ? "hidden" : ""}`}>
                <Text onChat={openChat} contents={contents} fonts={langFontChoices} fontSample={langSet?.sample} selected={selected} onSelect={pick} onSelectAll={setSelected} onEditMany={editMany} onEdit={editContent} onRemove={deleteBox} onAdvancedErase={advancedErase} eraseWith={settings.eraseWith} onEraseWith={(m) => saveNow({ eraseWith: m })} onRender={renderAgain} renderWith={settings.renderWith} onRenderWith={(m) => saveNow({ renderWith: m })} renderCodex={settings.renderCodex} onRenderCodex={(p) => saveNow({ renderCodex: { ...settings.renderCodex, ...p } })} onWarp={openWarp} onEditChar={editChar} current={frames} onCollapse={() => setRightOpen(false)} />
              </div>
              {/* 오른쪽 아래: 설정 창 여는 버튼 */}
              <div className="shrink-0 border-t bg-muted/40 p-2">
                <Button variant="outline" size="sm" className="w-full justify-start gap-2" onClick={() => setSettingsOpen(true)}>
                  <span>⚙</span>
                  <span>SETTINGS</span>
                </Button>
              </div>
            </Panel>
          )}
        </Group>

        {/* 접힌 TEXT: 얇은 띠 + 펼치기 */}
        {!rightOpen && (
          <button
            className="flex w-7 shrink-0 flex-col items-center gap-2 border-l bg-background pt-2 text-muted-foreground hover:bg-muted"
            onClick={() => setRightOpen(true)}
            title="Expand TEXT"
          >
            <span className="text-[10px]">◀</span>
            <span className="text-[10px] [writing-mode:vertical-rl]">TEXT</span>
          </button>
        )}
      </div>

      {warpFor && <WarpDialog value={warpFor.value} count={warpFor.ids.length} onChange={changeWarp} onOk={() => setWarpFor(null)} onCancel={cancelWarp} />}
      <SettingsDialog
        open={settingsOpen}
        settings={settings}
        fonts={langFontChoices}
        fontSample={langSet?.sample}
        font={font}
        onFont={set_font}
        autoFonts={langFonts}
        autoDefaults={langSet ? { big: langSet.big, small: langSet.small } : undefined}
        onChange={setSettings}
        needKey={needKey}
        dirty={settingsDirty}
        onSave={() => {
          const now = nowSaved();
          postSaved(now).then(() => setSavedText(JSON.stringify(now))).catch((e) => setProgress(`Settings not saved: ${(e as Error).message}`));
          setSettingsOpen(false); setNeedKey(false);
        }}
        onDiscard={() => { if (savedText) applySaved(JSON.parse(savedText)); setSettingsOpen(false); setNeedKey(false); }}
        onClose={() => { setSettingsOpen(false); setNeedKey(false); }}
      />

      <Toasts items={toasts} onClose={closeToast} />
      {guide && <Guide id={guide} ui={settings.ui} onClose={closeGuide} />}
      {keysHelp && <ShortcutHelp keys={settings.keys} ui={settings.ui} t={translator(settings.ui)} onClose={() => setKeysHelp(false)} />}

      <ProcessDialog
        open={gptDialog !== null}
        gpt
        pages={pages}
        initialPages={gptDialog ?? []}
        what={detectWhat.current}
        onCancel={() => setGptDialog(null)}
        onStart={(picked) => { setGptDialog(null); run(() => sendGpt(picked)); }}
      />
      <ProcessDialog
        open={processDialog !== null}
        pages={pages}
        initialPages={processDialog ?? []}
        what={detectWhat.current}
        onCancel={() => setProcessDialog(null)}
        onStart={(picked, what) => {
          detectWhat.current = what;
          setProcessDialog(null);
          run(() => handle_all(picked));
        }}
      />

      {setup && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60">
          <div className="w-[440px] rounded-lg border bg-background p-6 shadow-xl">
            <div className="text-sm font-medium">{setup.state === "error" ? "Model setup failed" : "Preparing AI models"}</div>
            <div className="mt-2 text-sm text-muted-foreground">{setup.text}{setup.pct !== null && setup.state !== "error" ? `  ${setup.pct}%` : ""}</div>
            {setup.state !== "error" && (
              <div className="mt-3 h-2 w-full overflow-hidden rounded bg-muted">
                <div className={`h-full bg-primary transition-all ${setup.pct === null ? "w-1/3 animate-pulse" : ""}`} style={setup.pct === null ? undefined : { width: `${setup.pct}%` }} />
              </div>
            )}
            <div className="mt-2 text-[11px] text-muted-foreground">Loading the models into memory. This runs once each time the app starts.</div>
            {setup.state === "error" && <Button className="mt-3" size="sm" onClick={() => setSetup(null)}>Close</Button>}
          </div>
        </div>
      )}

      {/* 하단 상태 줄 */}
      <footer className="flex h-7 shrink-0 items-center gap-3 border-t bg-background px-3 text-[11px] text-muted-foreground">
        <span>{contents.length} texts</span>
        <span>·</span>
        <span>{viewLabel[shownView]} view</span>
        <span>·</span>
        <span>{settings.source} → {settings.target}</span>
        {/* TRANSLATE 진행 막대: 칸 = API 호출, 응답이 온 칸만 색칠 */}
        {callBar && (
          <div className="ml-auto flex h-1.5 w-40 shrink-0 gap-0.5" title={`${callBar.filter(Boolean).length}/${callBar.length}`}>
            {callBar.map((done, k) => (
              <div key={k} className={`flex-1 rounded-sm ${done ? "bg-primary" : "bg-border"}`} />
            ))}
          </div>
        )}
        {progress && (
          <span className={`${callBar ? "" : "ml-auto "}rounded-full px-2.5 py-0.5 ${isError ? "bg-destructive/10 text-destructive" : "bg-accent text-accent-foreground"}`}>
            {progress}
          </span>
        )}
      </footer>
    </div>
  );
}
