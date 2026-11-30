import { Group, Panel, Separator } from "react-resizable-panels";
import { Button } from "@/components/ui/button";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Text, flipPatch } from "./components/editor/text";
import { Guide, HelpButton, ShortcutHelp, type GuideId } from "./components/editor/guide";
import { actionOf, comboOf } from "./components/editor/shortcuts";
import { translator } from "./components/editor/i18n";
import { SettingsDialog, DEFAULT_SETTINGS, PAGES_PER_CALL, loadKey, loadSettings, saveSettings, fetchSaved, postSaved, translateTarget, PROVIDERS, LOCAL_MODELS, type AppSettings, type SavedSettings } from "./components/editor/settings";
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
  angle?: number; //원본 줄의 기울기(도, 시계 방향 +). 렌더 때 이만큼 돌려서 찍는다
  user?: boolean; //＋ 로 직접 그린 상자. DETECT 를 다시 해도 남는다
  letter?: boolean; //mask 가 SAM 2.1 이 준 글자 모양 그대로다 (직접 그린 효과음 상자). 효과음 렌더가 이 마스크로 잰다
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
  const inpaint = saved.inpaint === "flux" ? "flux" : "lama";
  const claudeModel = PROVIDERS.claude.models.includes(saved.claudeModel ?? "") ? saved.claudeModel! : DEFAULT_SETTINGS.claudeModel;
  return { ...DEFAULT_SETTINGS, ...saved, provider, localModel, ocr, inpaint, claudeModel };
};

type PageContents = { [page: string]: Content[] };
//글자 하나의 서식 (By letter): 글자색·테두리(null = 없음)·폰트·크기 배율(나머지 글자 대비)·뒤틀기·기울기
export type CharStyle = { ch: string; color_set?: string; stroke_set?: string | null; edge_set?: number; font?: string; scale?: number; warp?: Warp };
export const charOf = (c: Content, i: number): CharStyle | undefined => (c.chars?.[i]?.ch === (c.translated ?? "")[i] ? c.chars?.[i] : undefined);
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
const post_inpaint = async (path: string, page: string, contents: Content[], src = page, model = "lama", tile?: number) => {
  const form = new FormData();
  form.append("model", model);
  if (tile) form.append("tile", String(tile));
  form.append("file", await (await fetch(src)).blob(), "image.png");
  form.append("contents", JSON.stringify(contents.map(({ pos, mask_area, mask, bubble_area, bubble_mask }) => ({ pos, mask_area, mask, bubble_area, bubble_mask }))));
  const r = await fetch(`${API}/${path}`, { method: "POST", body: form });
  if (!r.ok) throw new Error(`${r.status} ${(await r.text()).slice(0, 300)}`);
  return URL.createObjectURL(await r.blob());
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
const nonSfx = (contents: Content[]) => {
  const sfx = sfxTargets(contents).filter((s) => !s.user);   //사용자가 그린 효과음 상자는 탐지 중복이 아니니 그 안의 대사를 빼지 않는다
  const area = (b: area) => Math.max(0, b[2] - b[0]) * Math.max(0, b[3] - b[1]);
  return contents.filter((c) => !c.sfx && !sfx.some((s) => {
    const ov = Math.max(0, Math.min(c.pos[2], s.pos[2]) - Math.max(c.pos[0], s.pos[0])) * Math.max(0, Math.min(c.pos[3], s.pos[3]) - Math.max(c.pos[1], s.pos[1]));
    return ov > 0.4 * Math.max(1, Math.min(area(c.pos), area(s.pos)));
  }));
};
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
//효과음 상자마다 원본에서 잰 값 (글자색·회전·늘이기·글자 크기·중복 상자). 화면이 이 값으로 효과음을 그린다 (sfx.ts, 11-28)
const post_measure = async (page: string, erased: string, contents: Content[]) => {
  const form = new FormData();
  form.append("file", await (await fetch(page)).blob(), "image.png");
  form.append("erased", await (await fetch(erased)).blob(), "erased.png");
  form.append("contents", JSON.stringify(contents.filter((c) => c.sfx).map(({ id, pos, mask_area, word, box_word, translated, group, letter, mask, font_size, angle, sfx }) => ({ id, pos, mask_area, word, box_word, translated, group, letter, mask: letter ? mask : undefined, font_size, angle, sfx }))));
  const r = await fetch(`${API}/sfx_measure`, { method: "POST", body: form });
  if (!r.ok) throw new Error(`${r.status} ${(await r.text()).slice(0, 300)}`);
  return (await r.json()) as Record<string, Look>;
};
//잴 때의 상자 (이게 바뀌면 다시 잰다)
const lookKey = (c: Content) => `${c.pos.join(",")}|${c.mask_area?.join(",") ?? ""}|${c.mask?.length ?? 0}|${c.group ?? ""}|${c.box_word ?? ""}`;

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
  const scrollRef = useRef<HTMLDivElement>(null);
  const toggleFullscreen = () => {
    if (document.fullscreenElement) document.exitFullscreen();
    else scrollRef.current?.requestFullscreen();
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
  const [fit, setFit] = useState<"width" | "page">("page"); //기본은 한 화면 맞춤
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
  const target = translateTarget(settings);
  const modelName = target.model || settings.provider;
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

  //자동 저장 (코하루처럼): 상자·번역이 바뀌면 0.8초 뒤 project.json 에 씀. 첫 렌더는 건너뜀
  const firstSave = useRef(true);
  useEffect(() => {
    if (firstSave.current) { firstSave.current = false; return; }
    const id = window.setTimeout(() => {
      const contents: Record<string, Content[]> = {};
      for (const [url, c] of Object.entries(pageContents)) if (fileOf[url]) contents[fileOf[url]] = c;
      fetch(`${API}/projects/${encodeURIComponent(name)}/state`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ contents }),
      }).catch(() => {});
    }, 800);
    return () => window.clearTimeout(id);
  }, [pageContents, fileOf, name]);

  //지운 그림 저장/삭제 (PNG 파일로). 저장 못 해도 화면에는 지장 없다
  const erasedUrl = (page: string) => fileOf[page] && `${API}/projects/${encodeURIComponent(name)}/erased/${encodeURIComponent(fileOf[page])}`;
  const saveErased = async (page: string, url: string) => {
    const at = erasedUrl(page);
    if (at) await fetch(at, { method: "PUT", body: await (await fetch(url)).blob(), headers: { "Content-Type": "image/png" } }).catch(() => {});
  };
  const deleteErased = (page: string) => {
    const at = erasedUrl(page);
    if (at) fetch(at, { method: "DELETE" }).catch(() => {});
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
  const sfxFontChoices = useMemo(() => [AUTO_SFX_FONT, ...langFonts], [langFonts]);
  //효과음 폰트 (상자에 폰트가 없을 때): 설정의 효과음 폰트. Auto 면 글자 크기(look.cap) ÷ 페이지 폭 ≥ 5% 면 큰 글씨 폰트, 아니면 작은 글씨 폰트
  //크기를 모르는 옛 상자는 한국어 Jua, 다른 언어는 작은 글씨 폰트 (Jua 에는 그 언어 글자가 없다)
  const withSfxFont = (cs: Content[], pageW: number) => {
    const big = settings.sfxBig || langSet?.big, small = settings.sfxSmall || langSet?.small;
    const base = (fontSets?.languages[settings.target] ?? "ko") === "ko" ? "Jua" : small ?? "Jua";
    const pick = (c: Content) => {
      if (sfxFont.family !== AUTO_SFX_FONT.family) return sfxFont.family;
      const size = c.look?.cap ?? c.font_size;
      return size && pageW && big && small ? (size / pageW >= 0.05 ? big : small) : base;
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
    if (gone(settings.sfxBig) || gone(settings.sfxSmall)) setSettings((s) => ({ ...s, sfxBig: gone(s.sfxBig) ? "" : s.sfxBig, sfxSmall: gone(s.sfxSmall) ? "" : s.sfxSmall }));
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
  const found:Content[] = await post_image("detect",page,undefined,{ classes });
  const mine = (pageContents[page] ?? []).filter((c) => c.user);
  //사용자가 그린 상자가 이긴다: 같은 종류(대사/효과음)의 사용자 상자 안에 대부분 들어가는 탐지 상자는 버린다
  //(종류가 다르면 남긴다. 큰 효과음 상자 안의 말풍선 대사 등)
  const detected = found.filter((d) => !mine.some((u) => !!u.sfx === !!d.sfx && inside(d.pos, u.pos))).map((d, i) => ({ ...d, id: i }));
  const users = mine.map((c, i) => ({ ...c, id: detected.length + i, word: "", translated: undefined }));
  const contents = [...detected, ...users];
  setPageContents((prev)=>({...prev,[page]:contents}))
  return contents
}

//OCR: 페이지의 상자 전부(탐지 + ＋)를 읽는다. 원문·지우기 마스크·글자 크기·색·기울기가 채워진다
//boxes 만 읽어서 돌려준다 (화면에는 안 넣음). 손으로 정한 서식(글자색·테두리·폰트·크기)은 다시 읽어도 남긴다 (11-27)
const read_boxes = async (page: string, boxes: Content[]) => {
  if (!boxes.length) return boxes;
  const res: Content[] = await post_image("ocr", page, boxes.map(({ id, pos, bubble, bubble_area, bubble_mask, user, sfx, group, order }) => ({ id, pos, bubble, bubble_area, bubble_mask, user, sfx, group, order })) as Content[], { ocr: settings.ocr });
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

    const wanted = settings.calls === "auto" ? Math.ceil(detected.length / PAGES_PER_CALL) : settings.calls;
    const calls = Math.max(1, Math.min(wanted, lines.length));
    const size = Math.ceil(lines.length / calls);
    const parts = Array.from({ length: calls }, (_, k) => lines.slice(k * size, (k + 1) * size)).filter((p) => p.length);

    let arrived = 0;
    setCallBar(parts.map(() => false));
    setProgress(`TRANSLATE 0/${parts.length} (${modelName})`);
    //요청 하나가 실패해도 성공한 요청의 번역은 넣고, 에러는 그 뒤에 알린다
    let merged: { translations: Record<string, string>; error: unknown };
    try {
      merged = settle(await Promise.allSettled(parts.map((part, k) => translate(part).then((r) => {
        arrived++;
        setCallBar((bar) => bar && bar.map((v, j) => v || j === k));
        setProgress(`TRANSLATE ${arrived}/${parts.length} (${modelName})`);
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

const handle_inpaint=async(inpaint_model:string=inpaintModel,page=selectedPage!, target?:Content[], base?:string)=>{
    const contents = target ?? pageContents[page];
    if (!contents || !contents.length)return;
    await prepareModels();
    if (settings.inpaint === "flux") await prepareFlux();
    const image = await post_inpaint(inpaint_model,page,contents,base,settings.inpaint);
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
    if (!contents || !erased || !contents.some((c) => c.sfx && c.translated?.trim() && c.look?.k !== lookKey(c))) return contents;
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
    const per = settings.calls === "auto" ? PAGES_PER_CALL : Math.ceil(targets.length / settings.calls);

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
        const regroup = new Set((prev ?? []).filter((c) => !c.mask && c.group != null).map((c) => c.group));
        const unread = (prev ?? []).filter((c) => !c.mask || (c.group != null && regroup.has(c.group)));   //아직 안 읽은 상자 (새로 그렸거나 잇기를 바꾼 것). 묶음은 통째로
        //전에 찾은 상자를 다시 쓴다
        if (prev?.length && !unread.length && sameKind) {
            detected[page] = prev;
            reused.add(page);
        } else if (prev && unread.length < prev.length && sameKind && inpaintedImgs[page]) {
            //전에 처리한 쪽에 안 읽은 상자가 있다 → 그 상자만 읽고, 지운 그림 위에 그 자리만 더 지우고, 그 상자만 번역한다 (11-27. 전에는 쪽 전체를 처음부터 다시 했고 다른 상자의 색·크기가 사라졌다)
            setProgress(`OCR ${page_num+1}/${targets.length}`);
            const old = new Map(prev.filter((c) => !unread.includes(c) && c.word && c.translated).map((c) => [c.word, c.groupText ?? c.translated]));   //원문이 같으면 전 번역을 옮겨서 다시 번역하지 않는다
            const read = applyTranslations(await read_boxes(page, unread), (c) => old.get(c.word));
            //사용자가 그린 상자가 이긴다: 새로 그린 상자 안에 대부분 들어가는 같은 종류의 탐지 상자는 뺀다 (handle_detect 와 같은 규칙)
            const mine = read.filter((c) => c.user);
            const kept = prev.filter((c) => unread.includes(c) || c.user || !mine.some((u) => !!u.sfx === !!c.sfx && inside(c.pos, u.pos)));
            detected[page] = kept.flatMap((c) => (unread.includes(c) ? read.filter((r) => r.id === c.id) : [c]));
            added[page] = read;
            setPageContents((p) => ({ ...p, [page]: detected[page] }));
        } else {
            setProgress(`DETECT ${page_num+1}/${targets.length}`);
            const old = new Map((prev ?? []).filter((c) => c.word && c.translated).map((c) => [c.word, c.groupText ?? c.translated]));   //원문이 같으면 전 번역을 옮겨서 다시 번역하지 않는다
            const read = await handle_ocr(page, await handle_detect(page));
            detected[page] = applyTranslations(read, (c) => (c.translated ? undefined : old.get(c.word)));
        }
        if (page_num + 1 - start >= per || page_num + 1 === targets.length) send(page_num + 1);
    }
    const translating = Promise.allSettled(requests).then(settle);   //하나가 실패해도 나머지 번역은 살린다

    for (const [i, page] of targets.entries()) {
      if (reused.has(page) && inpaintedImgs[page]) continue;
      setProgress(`INPAINT ${i + 1}/${targets.length} `);
      erasedNow[page] = added[page] ? await handle_inpaint(inpaintModel, page, added[page], inpaintedImgs[page]) : await handle_inpaint(inpaintModel, page, detected[page]);
    }

    setProgress("Waiting for translation...");
    const { translations, error } = await translating;
    const done: PageContents = {};
    for (const [pi, page] of targets.entries()) {
      done[page] = applyTranslations(detected[page], (c) => translations[gid(pi, c.id)]);
    }
    setPageContents((prev) => ({ ...prev, ...done }));
    for (const [i, page] of targets.entries()) {
      if (!sfxTargets(done[page]).length) continue;
      setProgress(`RENDER ${i + 1}/${targets.length}`);
      await ensureLooks(page, done[page], erasedNow[page] ?? inpaintedImgs[page]);
    }
    setView("rendered");
    if (error) throw error;
    setProgress(`Done · ${targets.length} pages`);

    
}
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [imgSize, setImgSize] = useState<[number, number]>([0, 0]);
  const removeBox = useCallback((id: number) => {
    const page = selectedPage;
    if (!page) return;
    setPageContents((prev) => ({ ...prev, [page]: ungroup(prev[page] ?? [], id, true).filter((c) => c.id !== id) }));
  }, [selectedPage]);
  const [addingBox, setAddingBox] = useState(false);
  const [addTool, setAddTool] = useState<"rect" | "trash" | "link" | "brush">("rect"); //사각형 드래그 / 상자 누르면 삭제 / 상자 잇기 / 칠해서 지우기
  const [brush, setBrush] = useState(30); //지우기 붓 굵기 (이미지 px)
  //이 쪽의 상자를 전부 없앤다. 지운 그림·효과음 그림도 같이 버려서 쪽이 원본으로 돌아간다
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
    setProgress("Removed all boxes on this page");
  };
  //원상복구(TEXT 패널의 Restore 버튼): 상자가 지운 자리를 원본으로 되돌리고 상자(번역)를 뺀다 → 그 자리는 다시 원문
  const restoreBox = async (id: number) => {
    const page = selectedPage, c = page ? pageContents[page]?.find((x) => x.id === id) : undefined;
    if (!page || !c) return;
    try {
      const erased = inpaintedImgs[page];
      if (erased) setErased(page, await post_pair("restore", page, erased, [{ pos: c.pos, mask_area: c.mask_area, mask: c.mask }]));
      removeBox(id);
    } catch (e) { setProgress(`Restore error: ${(e as Error).message}`); }
  };
  //고급 지우기 (TEXT 패널의 Advanced erase 버튼, 11-27): 고른 상자를 FLUX.3 Klein 으로 다시 지운다. 설정의 지우기 모델이 LaMa 여도 FLUX 로
  //상자마다: 그 자리를 원본으로 되돌리고(/restore) → 그 상자만 FLUX 로 지운다. 상자를 쪼개지 않게 조각을 크게(2048) 준다
  const advancedErase = async (ids: number[]) => {
    const page = selectedPage;
    const boxes = (page ? pageContents[page] ?? [] : []).filter((c) => ids.includes(c.id));
    let erased = page ? inpaintedImgs[page] : undefined;
    if (!page || !boxes.length) return;
    if (!erased) return setProgress("Advanced erase: run PROCESS on this page first");
    try {
      await prepareModels();
      await prepareFlux();
      for (const [i, c] of boxes.entries()) {
        setProgress(`ADVANCED ERASE ${i + 1}/${boxes.length}`);
        const restored = await post_pair("restore", page, erased, [{ pos: c.pos, mask_area: c.mask_area, mask: c.mask }]);
        const image = await post_inpaint(inpaintModel, page, [c], restored, "flux", 2048);
        URL.revokeObjectURL(restored);
        setErased(page, image);
        erased = image;
      }
      setProgress(`Advanced erase done · ${boxes.length}`);
    } catch (e) { setProgress(`Advanced erase error: ${(e as Error).message}`); }
  };
  //붓으로 칠한 자리를 LaMa 로 지운다 (지운 이미지가 있으면 그 위에, 없으면 원본에)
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
      await handle_inpaint(inpaintModel, page, [{ id: -1, pos: area, mask_area: area, mask: cv.toDataURL("image/png").split(",")[1], word: "", page: 1, bubble: null }], inpaintedImgs[page]);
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
    if (addTool === "trash") {   //누른 자리에 있는 상자 중 가장 작은 것을 지운다
      const hit = (pageContents[selectedPage] ?? []).filter((c) => at[0] >= c.pos[0] && at[0] <= c.pos[2] && at[1] >= c.pos[1] && at[1] <= c.pos[3])
        .sort((a, b) => (a.pos[2] - a.pos[0]) * (a.pos[3] - a.pos[1]) - (b.pos[2] - b.pos[0]) * (b.pos[3] - b.pos[1]))[0];
      if (hit) removeBox(hit.id);
      return;
    }
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    addStart.current = at;
    if (addTool === "brush") setPenPath([at]);
    else setAddRect([...at, ...at] as [number, number, number, number]);
  };
  const onAddMove = (e: React.PointerEvent) => {
    if (!addStart.current) return;
    const [x, y] = toImg(e), [sx, sy] = addStart.current;
    if (addTool === "brush") setPenPath((p) => [...p, [x, y]]);
    else setAddRect([Math.min(sx, x), Math.min(sy, y), Math.max(sx, x), Math.max(sy, y)]);
  };
  const onAddUp = () => {
    const page = selectedPage;
    if (addTool === "brush") {
      if (addStart.current && page && penPath.length) void eraseStroke(page, penPath);
      addStart.current = null;
      setPenPath([]);
      return;
    }
    const r = addRect;
    addStart.current = null;
    setAddRect(null);
    setPenPath([]);
    if (!r || !page || r[2] - r[0] < 4 || r[3] - r[1] < 4) return;
    setPageContents((prev) => {
      const cur = prev[page] ?? [];
      const id = cur.reduce((m, x) => Math.max(m, x.id), -1) + 1;
      return { ...prev, [page]: [...cur, { id, pos: r, word: "", page: 1, bubble: null, user: true, sfx: true }] };   //그린 상자는 처음엔 Auto(효과음 모델)
    });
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
  const hasRendered = !!curContents?.some((c) => c.translated);
  const shownView: View = view === "rendered" && hasRendered ? "rendered" : view !== "original" && hasInpainted ? "inpainted" : "original";

  useEffect(() => {
    if (!selectedPage || !canvasRef.current) return;
    const canvas = canvasRef.current;
    let stale = false;
    (async () => {
      await ensureFont(font);
      const image = await loadImage(shownView === "original" ? selectedPage : curInpainted ?? selectedPage);
      const W = image.naturalWidth, H = image.naturalHeight, cs = withSfxFont(curContents ?? [], W);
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
  }, [selectedPage, curInpainted, curContents, font, shownView, upper, sfxFont.family, settings.sfxBig, settings.sfxSmall, langSet, fontSets]);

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
      const i = pages.indexOf(page), base = inpaintedImgs[page] ?? page;
      const image = await loadImage(base), W = image.naturalWidth, H = image.naturalHeight, cs = withSfxFont(measured[page], W);
      await ensureBoxFonts(cs);
      const file = { name: pageFileName(i, names?.[i]), blob: await renderToPng(base, shout(nonSfx(cs)), font, cs, (ctx) => drawSfx(ctx, cs, W, H, sfxOpts)) };
      if (folder) await saveToFolderDesktop(folder, file);
      else if (dir) await saveToFolder(dir, file);
      else files.push(file);
      setProgress(`EXPORT ${++done}/${targets.length}`);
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
    if (step !== "translate") await prepareModels();
    if (step === "ocr") await prepareOcr();
    if (step === "translate") await handle_translate_pages(targetPages);
    else for (const [i, page] of targetPages.entries()) {
      setProgress(`${label} ${i + 1}/${targetPages.length}`);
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
    editContent(d.id, { box: [cx - w, cy - h, cx + w, cy + h].map(Math.round) as area, move: undefined });
  };
  //휠로 글자 크기 (11-28): 고른 글자 위에서 휠을 굴리면 고른 것 전부의 Size px 가 10% 씩 커지거나 작아진다. Size px 가 없으면 지금 그려진 크기에서 시작
  const viewRef = useRef<HTMLDivElement>(null);
  const wheelRef = useRef<(e: WheelEvent) => void>(() => {});
  wheelRef.current = (e: WheelEvent) => {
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
    const el = viewRef.current;
    if (!el) return;
    const on = (e: WheelEvent) => wheelRef.current(e);
    el.addEventListener("wheel", on, { passive: false });   //React 의 onWheel 은 페이지 스크롤을 못 막는다
    return () => el.removeEventListener("wheel", on);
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
    unmove: () => editMany(selected, { move: undefined, box: undefined, rotate_set: undefined }),
    process: () => setProcessDialog(targetPages),
    export: () => void run(handle_export),
    help: () => setKeysHelp(true),
  };
  const keyRef = useRef(keyActions);
  keyRef.current = keyActions;
  const keysOff = settingsOpen || processDialog !== null;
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
        <button
          type="button"
          className={`flex h-8 w-8 items-center justify-center rounded-lg border text-lg leading-none transition-colors ${addingBox ? "bg-primary text-primary-foreground" : "hover:bg-muted"}`}
          onClick={() => setAddingBox(!addingBox)}
          title="Add or remove text boxes"
        >
          ＋
        </button>
        {addingBox && ([
          ["rect", "Add detection area", <rect key="r" x="4" y="5" width="16" height="14" rx="1.5" strokeDasharray="4 2.5" />],
          ["trash", "Trash: click a box to remove it", <g key="t"><path d="M3 6h18" /><path d="M8 6V4h8v2" /><path d="M19 6l-1 14H6L5 6" /><path d="M10 11v6M14 11v6" /></g>],
          ["clear", "Remove all detection areas", <g key="u"><path d="M3 12a9 9 0 1 0 3-6.7L3 8" /><path d="M3 3v5h5" /></g>],
          ["link", "Link detection areas", <g key="l"><path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7" /><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7" /></g>],
          ["brush", "Erase brush: paint over anything to erase it", <g key="b"><path d="M9.06 11.9l8.07-8.06a2.85 2.85 0 1 1 4.03 4.03l-8.06 8.08" /><path d="M7.07 14.94c-1.66 0-3 1.35-3 3.02 0 1.33-2.5 1.52-2 2.02 1.08 1.1 2.49 2.02 4 2.02 2.2 0 4-1.8 4-4.04a3.01 3.01 0 0 0-3-3.02z" /></g>],
        ] as const).map(([tool, tip, icon]) => (
          <button key={tool} type="button" className={`flex h-8 w-8 items-center justify-center rounded-lg border transition-colors ${addTool === tool ? "bg-primary text-primary-foreground" : "hover:bg-muted"}`} onClick={() => (tool === "clear" ? clearBoxes() : setAddTool(tool))} title={tip}>   {/* clear 는 고르는 도구가 아니라 누르면 바로 하는 일 */}
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">{icon}</svg>
          </button>
        ))}
        {addingBox && addTool === "brush" && (
          <label className="flex items-center gap-1 text-xs text-muted-foreground" title="Brush size (image px)">
            <input type="range" min={4} max={200} value={brush} onChange={(e) => setBrush(Number(e.target.value))} className="w-20" />
            <span className="w-7 tabular-nums">{brush}</span>
          </label>
        )}

        <div className="ml-1 flex overflow-hidden rounded-lg border bg-background text-xs">
          {(["original", "inpainted", "rendered"] as const).map((v) => (
            <button
              key={v}
              type="button"
              className={`px-3 py-1.5 transition-colors ${shownView === v ? "bg-primary text-primary-foreground" : "hover:bg-muted"}`}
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
          <Button variant="secondary" size="sm" onClick={() => setProcessDialog(pages)}>PROCESS ALL</Button>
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
           <div ref={scrollRef} className={`relative h-full overflow-auto ${fullscreen ? "bg-black" : "bg-muted/60"}`}>
            {/* 위 가운데 떠 있는 보기 버튼: 전체화면 / 한 화면에 맞춤 / 폭에 맞춤 */}
            <div className="sticky top-2 z-10 flex justify-center">
              <div className="flex overflow-hidden rounded-lg border bg-background/90 text-xs shadow-sm backdrop-blur">
                <button className={`px-2.5 py-1 hover:bg-muted ${fullscreen ? "bg-primary text-primary-foreground" : ""}`} onClick={toggleFullscreen} title="Fullscreen">⛶</button>
                <button className={`border-l px-2.5 py-1 hover:bg-muted ${fit === "page" ? "bg-primary text-primary-foreground" : ""}`} onClick={() => setFit("page")} title="Fit page">↔ fit</button>
                <button className={`border-l px-2.5 py-1 hover:bg-muted ${fit === "width" ? "bg-primary text-primary-foreground" : ""}`} onClick={() => setFit("width")} title="Fit width">↕ fit</button>
                <button className="border-l px-2.5 py-1 hover:bg-muted disabled:opacity-40" disabled={pageIndex <= 0} onClick={() => stepPage(-1)} title="Previous page (←)">‹ prev</button>
                <button className="border-l px-2.5 py-1 hover:bg-muted disabled:opacity-40" disabled={pageIndex < 0 || pageIndex >= pages.length - 1} onClick={() => stepPage(1)} title="Next page (→)">next ›</button>
              </div>
            </div>
            {/* 흰 카드는 그림 크기를 그대로 따라간다 (카드에 높이 제한을 주면 그림만 삐져나옴). 그림 최대 높이 = 화면 - 상단바/하단줄/여백/카드 패딩 */}
            <div className={`flex justify-center px-8 pb-8 pt-4 ${fit === "page" ? "h-[calc(100%-2.25rem)] items-center" : "min-h-full items-start"}`}>
              <div className={`inline-block max-w-full rounded-md p-2 ${fullscreen ? "bg-black" : "bg-background shadow-[0_8px_30px_rgba(0,0,0,0.12)] ring-1 ring-black/5"}`}>
                <div ref={viewRef} className="relative inline-block overflow-visible">
                  <canvas
                    ref={canvasRef}
                    className={`block rounded-sm ${
                      fit === "page" ? `h-auto w-auto max-w-full ${fullscreen ? "max-h-[calc(100vh-5.5rem)]" : "max-h-[calc(100vh-10.5rem)]"}` : "h-auto max-w-full"
                    }`}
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
                  {imgSize[0] > 0 && (curContents ?? []).some((c) => c.user && !c.word && !c.translated) && (
                    <svg className="pointer-events-none absolute inset-0 z-20 h-full w-full overflow-visible" viewBox={`0 0 ${imgSize[0]} ${imgSize[1]}`} preserveAspectRatio="none">
                      {(curContents ?? []).filter((c) => c.user && !c.word && !c.translated).map((c) => (
                        <rect key={c.id} x={c.pos[0]} y={c.pos[1]} width={c.pos[2] - c.pos[0]} height={c.pos[3] - c.pos[1]} fill="rgba(59,130,246,0.12)" stroke="#3b82f6" strokeWidth={2} strokeDasharray="6 4" vectorEffect="non-scaling-stroke" />
                      ))}
                    </svg>
                  )}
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
                  {addingBox && addTool !== "link" && imgSize[0] > 0 && (
                    <div className={`absolute inset-0 z-30 touch-none ${addTool === "trash" ? "cursor-pointer" : "cursor-crosshair"}`} onPointerDown={onAddDown} onPointerMove={onAddMove} onPointerUp={onAddUp} onPointerCancel={onAddUp}>
                      <svg className="pointer-events-none h-full w-full overflow-visible" viewBox={`0 0 ${imgSize[0]} ${imgSize[1]}`} preserveAspectRatio="none">
                        {addTool === "trash" && (curContents ?? []).map((c) => (
                          <rect key={c.id} x={c.pos[0]} y={c.pos[1]} width={c.pos[2] - c.pos[0]} height={c.pos[3] - c.pos[1]} fill="rgba(239,68,68,0.10)" stroke="#ef4444" strokeWidth={2} vectorEffect="non-scaling-stroke" />
                        ))}
                        {addRect && <rect x={addRect[0]} y={addRect[1]} width={addRect[2] - addRect[0]} height={addRect[3] - addRect[1]} fill="rgba(59,130,246,0.15)" stroke="#3b82f6" strokeWidth={2} strokeDasharray="6 4" vectorEffect="non-scaling-stroke" />}
                        {penPath.length > 0 && <polyline points={(penPath.length > 1 ? penPath : [penPath[0], penPath[0]]).map((q) => q.join(",")).join(" ")} fill="none" stroke="rgba(239,68,68,0.45)" strokeWidth={brush} strokeLinecap="round" strokeLinejoin="round" />}
                      </svg>
                    </div>
                  )}
                </div>
              </div>
            </div>
           </div>
          </Panel>

          {rightOpen && <Separator className="w-px bg-border transition-colors hover:bg-primary/50" />}
          {/* 오른쪽: 글자 목록 + 설정 */}
          {rightOpen && (
            <Panel defaultSize="20%" minSize="14%" className="flex flex-col border-l bg-background">
              <div className="min-h-0 flex-1 overflow-y-auto">
                <Text contents={contents} fonts={langFontChoices} fontSample={langSet?.sample} selected={selected} onSelect={pick} onSelectAll={setSelected} onEditMany={editMany} onEdit={editContent} onRemove={removeBox} onRestore={restoreBox} onAdvancedErase={advancedErase} onWarp={openWarp} onEditChar={editChar} current={frames} onCollapse={() => setRightOpen(false)} />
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
        sfxFonts={sfxFontChoices}
        sfxFont={sfxFont}
        onSfxFont={setSfxFont}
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
