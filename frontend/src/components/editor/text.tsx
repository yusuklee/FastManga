import { memo, useEffect, useRef, useState } from "react";
import { charOf, unmoved, type CharStyle, type Content, type FontChoice } from "../../Project";
import { FontPicker } from "./fontpicker";
import { OutlinePicker } from "./outlinepicker";
import { NumInput } from "./numinput";
import { IMAGE_MODELS, IMAGE_QUALITIES, type CodexSet } from "./settings";

const PAGE_FONT: FontChoice = { family: "Page font" }; //상자 폰트 안 정함 = 설정의 폰트

//Direction (11-29): 쓰는 방향을 지금 그려진 것의 반대로(dir), 글자 크기는 정하지 않고(size 지움) 자리에 들어가게 맞춘다.
//효과음·말풍선 밖 대사는 자리(파란 테두리)를 같은 가운데에서 90도 돌린다 (가로·세로 길이를 바꿈). 말풍선 안 대사는 자리 그대로
//f = 지금 그려진 자리 (v = 세로쓰기, box = 글자를 맞춰 넣는 자리). → 상자에 넣을 값 (그려진 적이 없으면 null). TEXT 칸의 Direction 버튼과 단축키가 쓴다
export function flipPatch(c: Content, f: { v?: boolean; box?: number[] } | undefined): Partial<Content> | null {
  if (!f) return null;
  const dir = f.v ? "h" as const : "v" as const, [mx, my] = c.move ?? [0, 0];
  const b = c.box ? [c.box[0] + mx, c.box[1] + my, c.box[2] + mx, c.box[3] + my] : f.box;
  if ((c.bubble && !c.sfx) || !b) return { dir, size: undefined };
  const cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2, w = (b[2] - b[0]) / 2, h = (b[3] - b[1]) / 2;
  return { dir, box: [cx - h, cy - w, cx + h, cy + w], move: undefined, size: undefined };
}

//오른쪽 글자 목록. 항목을 누르면 원문과 번역문 입력칸이 펼쳐진다
//버튼 + 톱니바퀴 (12-01): 버튼은 고른 글자에 그 일을 하고, 톱니바퀴는 그때 쓸 방식을 고르는 작은 창을 연다
//  render = 다시 그리기 (Font = 설정의 폰트로 / Codex). Codex 를 고르면 그 아래에 Codex 의 모델과 생각 수준 칸이 뜬다. erase = 다시 지우기 (LaMa / FLUX, 12-03 에 Codex 를 빼고 LaMa 를 넣음)
const GEAR = {
  erase: { label: "Erase", names: { lama: "LaMa", flux: "FLUX.3 Klein" }, tip: (n: string) => `Erase this text again with ${n}` },
  render: { label: "Render", names: { font: "Font", codex: "Codex" }, tip: (n: string) => (n === "Font" ? "Draw this text again with the font from Settings" : `Draw this text again with ${n}`) },
} as const;
const gearPick = "h-7 rounded border bg-background px-1 text-xs outline-none hover:bg-muted";
function GearButton<K extends keyof typeof GEAR>({ kind, className, value, onPick, codex, onCodex, onRun }: {
  kind: K; className: string; value: keyof (typeof GEAR)[K]["names"] & string; onPick?: (m: keyof (typeof GEAR)[K]["names"] & string) => void;
  codex?: CodexSet; onCodex?: (patch: Partial<CodexSet>) => void; onRun: () => void;
}) {
  const [open, setOpen] = useState(false);
  const g = GEAR[kind], names = g.names as Record<string, string>, set: CodexSet = codex ?? { image: "gpt-image-2.6-flare", quality: "auto" };
  const now = names[value] + (value === "codex" ? ` · ${set.image.replace("gpt-image-", "")} · ${set.quality}` : "");
  return (
    <span className={`relative inline-flex ${className}`}>
      <button type="button" {...{ [kind === "erase" ? "data-advanced-erase" : "data-render"]: "" }} className="h-8 rounded-l-lg border bg-background px-2 text-xs hover:bg-muted" onClick={onRun} title={g.tip(names[value])}>{g.label}</button>
      <button type="button" {...{ [`data-${kind}-gear`]: "" }} className="flex h-8 w-6 items-center justify-center rounded-r-lg border border-l-0 bg-background text-muted-foreground hover:bg-muted" onClick={() => setOpen(!open)} title={`${g.label} uses ${now}`}>
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><circle cx="12" cy="12" r="3.4" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1l2.1-2.1M17 7l2.1-2.1" /></svg>
      </button>
      {open && (
        <span {...{ [`data-${kind}-menu`]: "" }} className="absolute left-0 top-9 z-20 flex w-44 flex-col gap-1.5 rounded-lg border bg-background p-2 shadow-md">
          <select {...{ [`data-${kind}-method`]: "" }} className={gearPick} value={value} onChange={(e) => onPick?.(e.target.value as typeof value)}>
            {Object.keys(names).map((m) => <option key={m} value={m}>{names[m]}</option>)}
          </select>
          {value === "codex" && (
            <>
              <select {...{ [`data-${kind}-image`]: "" }} className={gearPick} value={set.image} onChange={(e) => onCodex?.({ image: e.target.value as CodexSet["image"] })}>
                {IMAGE_MODELS.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
              </select>
              <select {...{ [`data-${kind}-quality`]: "" }} className={gearPick} value={set.quality} onChange={(e) => onCodex?.({ quality: e.target.value as CodexSet["quality"] })}>
                {IMAGE_QUALITIES.map((m) => <option key={m} value={m}>Quality {m}</option>)}
              </select>
              {/* 사용자 요구사항 (12-03): Codex 지시문 끝에 붙는다. PROCESS 의 효과음 그리기 Codex 도 같은 값 */}
              <textarea {...{ [`data-${kind}-note`]: "" }} rows={3} className="rounded border bg-background px-1.5 py-1 text-xs outline-none placeholder:text-muted-foreground" placeholder="Requests for Codex (optional)"
                value={set.note ?? ""} onChange={(e) => onCodex?.({ note: e.target.value })} />
            </>
          )}
        </span>
      )}
    </span>
  );
}

export const Text = memo(function Text({
  contents,
  fonts,
  fontSample,
  selected,
  onSelect,
  onSelectAll,
  onEditMany,
  onEdit,
  onRemove,
  onAdvancedErase,
  eraseWith,
  onEraseWith,
  onRender,
  renderWith,
  onRenderWith,
  renderCodex,
  onRenderCodex,
  onWarp,
  onEditChar,
  current,
  onCollapse,
  onChat,
}: {
  contents: Content[];
  fonts: FontChoice[]; //상자별 폰트 선택지 (번역 언어의 폰트 묶음)
  fontSample?: string; //폰트 목록의 견본 글
  selected: number[]; //고른 상자들. 하나면 그 항목이 펼쳐지고, 여럿이면 표시만 된다
  onSelect: (id: number, add: boolean) => void; //add = Ctrl+클릭 (고른 것에 넣거나 빼기)
  onSelectAll: (ids: number[]) => void; //한 번에 고르기 (All / Text / Sound Effect 버튼)
  onEditMany: (ids: number[], patch: Partial<Content>) => void; //고른 여러 상자의 서식을 한 번에 바꾸기
  onEdit: (id: number, patch: Partial<Content>) => void; //번역문·폰트·크기 직접 고치기 → 그림·내보내기에 반영
  onRemove?: (id: number) => void; //Delete: 상자를 빼고 그 자리를 원본 그림으로 되돌린다 (예전의 Reset 과 합침)
  onAdvancedErase?: (ids: number[]) => void; //Erase 버튼(예전 Advanced erase): 고른 상자를 더 좋은 모델로 다시 지운다 (느리지만 그림 위 글자를 더 깨끗이)
  eraseWith?: "lama" | "flux"; //Erase 가 쓰는 모델
  onEraseWith?: (m: "lama" | "flux") => void; //버튼 옆 톱니바퀴에서 모델을 고름
  onRender?: (ids: number[]) => void; //Render 버튼: 고른 글자를 다시 그린다 (Font = 설정의 폰트로, Codex = 효과음을 Codex 가 그림)
  renderWith?: "font" | "codex";
  onRenderWith?: (m: "font" | "codex") => void;
  renderCodex?: CodexSet; onRenderCodex?: (patch: Partial<CodexSet>) => void; //Render 를 Codex 로 할 때의 그림 모델 · Quality (맡는 모델·생각 수준은 설정 창)
  onWarp?: (ids: number[], letter?: number) => void; //뒤틀기·기울기 창 (효과음만). letter: By letter 로 고른 글자 자리
  onEditChar?: (id: number, index: number, patch: Partial<CharStyle>) => void; //글자 하나의 서식 (By letter)
  current?: Map<number, { font?: string; size?: number; edge?: number; cx: number; cy: number; w: number; h: number; v?: boolean; box?: number[] }>; //지금 그려진 폰트·크기·테두리 두께·자리·세로쓰기 (Font·Size px·두께 칸, Direction 버튼)
  onCollapse?: () => void; //패널 접기 (VS Code 사이드바처럼)
  onChat?: () => void; //제목 줄의 CHAT 탭 (chat.tsx 로 바꾼다)
}) {
  const [openGroup, setOpenGroup] = useState(true);
  //Font 칸: 상자에 정한 폰트, 없으면 지금 그려진 폰트 (11-28). 목록의 Page font 를 고르면 설정의 폰트로 돌아간다
  const shownFont = (c: Content): FontChoice => {
    const name = c.font ?? current?.get(c.id)?.font;
    return name ? fonts.find((f) => f.family === name) ?? { family: name } : PAGE_FONT;
  };
  const flip = (c: Content) => {
    const patch = flipPatch(c, current?.get(c.id));
    if (patch) onEdit(c.id, patch);
  };
  //Size px 칸: 상자에 정한 크기, 없으면 지금 그려진 크기 (11-28)
  const shownSize = (c: Content) => c.size ?? (current?.get(c.id)?.size ? Math.round(current.get(c.id)!.size!) : "");
  //테두리 두께 칸 (11-29): 상자에 정한 두께, 없으면 지금 그려진 두께. 0 = 테두리 없음
  const shownEdge = (c: Content) => c.edge_set ?? current?.get(c.id)?.edge ?? "";
  //By letter (11-28): 고른 글자(상자 id, 번역문 안 자리). 있으면 서식 칸이 그 글자에만. 고르는 목록이 열린 상자
  const [letter, setLetter] = useState<{ id: number; i: number } | null>(null);
  const [letterMenu, setLetterMenu] = useState<number | null>(null);
  useEffect(() => { setLetter(null); setLetterMenu(null); }, [selected]);
  //화면에서 글자를 눌러 골랐을 때 그 항목이 목록에 보이게 한다
  const listRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (selected.length === 1) listRef.current?.querySelector(`[data-box="${selected[0]}"]`)?.scrollIntoView({ block: "nearest" });
  }, [selected]);
  //한 번에 고르기: 이미 딱 그것들이 골라져 있으면 다시 눌러 푼다
  const sets: [string, number[]][] = [["All", contents.map((c) => c.id)], ["Text", contents.filter((c) => !c.sfx).map((c) => c.id)], ["Sound Effect", contents.filter((c) => c.sfx).map((c) => c.id)]];
  //여러 개를 골랐을 때 한 번에 바꾸는 칸에 보여 줄 값: 고른 것 중 첫 상자의 것
  const first = selected.length > 1 ? contents.find((c) => selected.includes(c.id)) : undefined;
  const same = (ids: number[]) => ids.length > 0 && ids.length === selected.length && ids.every((id) => selected.includes(id));

  return (
    <div>
      {/* 제목 · 한 번에 고르기 · 여러 개 바꾸기는 목록을 스크롤해도 위에 붙어 있다 */}
      <div className="sticky top-0 z-10 bg-background">
      <div className="flex h-9 items-center border-b pr-2 text-[11px] font-semibold tracking-wide text-muted-foreground">
        <button onClick={() => setOpenGroup(!openGroup)} className={`flex h-full items-center gap-2 px-3 hover:bg-muted ${onChat ? "border-b-2 border-primary text-foreground" : "flex-1"}`}>
          <span className="text-[9px]">{openGroup ? "▼" : "▶"}</span>
          <span>TEXT</span>
          <span className="rounded-full bg-muted px-2 py-0.5 text-[10px]">{contents.length}</span>
        </button>
        {onChat && <button type="button" data-chat-tab className="h-full px-3 hover:bg-muted" onClick={onChat}>CHAT</button>}
        {onChat && <span className="flex-1" />}
        {onCollapse && (
          <button className="rounded px-1 text-[10px] hover:bg-muted" onClick={onCollapse} title="Collapse">▶</button>
        )}
      </div>

      {openGroup && contents.length > 0 && (
        <div className="flex items-center gap-1 border-b px-2 py-1.5 text-[11px]">
          <span className="mr-1 text-muted-foreground">Select</span>
          {sets.map(([label, ids]) => (
            <button key={label} type="button" disabled={!ids.length} title={`Select ${label === "All" ? "every text" : label === "Sound Effect" ? "the sound effects" : "the dialogue"} on this page (Ctrl+click a text to add or remove one)`}
              className={`rounded-md border px-2 py-0.5 disabled:opacity-40 ${same(ids) ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted"}`}
              onClick={() => onSelectAll(same(ids) ? [] : ids)}>{label}</button>
          ))}
          {selected.length > 1 && <span className="ml-auto text-muted-foreground">{selected.length} selected</span>}
        </div>
      )}
      {/* 여러 개를 골랐을 때: 고른 것 전부의 글자색·테두리·폰트·크기를 한 번에 바꾼다 (항목 하나를 펼쳤을 때와 같은 칸) */}
      {openGroup && first && (
        <div data-batch className="border-b bg-accent/40 px-2 py-2">
          <div className="flex items-end gap-2">
            <label>
              <p className="text-[10px] font-medium text-muted-foreground">Text color</p>
              <input type="color" value={first.color_set ?? (first.color && first.color.length === 7 ? first.color : "#000000")} onChange={(e) => onEditMany(selected, { color_set: e.target.value })} className="h-8 w-12 cursor-pointer rounded-lg border bg-background p-0.5" title="Text color of every selected text" />
            </label>
            <div>
              <p className="text-[10px] font-medium text-muted-foreground">Outline</p>
              <OutlinePicker color={first.stroke_set ?? (first.stroke && first.stroke.length === 7 ? first.stroke : "#ffffff")} edge={shownEdge(first)} onColor={(v) => onEditMany(selected, { stroke_set: v })} onEdge={(v) => onEditMany(selected, { edge_set: v })} title="Outline color and thickness of every selected text" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-[10px] font-medium text-muted-foreground">Font</p>
              <FontPicker inline sample={fontSample} fonts={[PAGE_FONT, ...fonts]} value={shownFont(first)} onChange={(f) => onEditMany(selected, { font: f === PAGE_FONT ? undefined : f.family })} />
            </div>
          </div>
          <div className="mt-2 flex items-end gap-2">
            <label className="w-20">
              <p className="text-[10px] font-medium text-muted-foreground">Size px</p>
              <NumInput min={4} max={999} placeholder="auto" value={shownSize(first)} onValue={(v) => onEditMany(selected, { size: v })} className="h-8 w-full rounded-lg border bg-background px-2 text-sm outline-none focus:border-primary" />
            </label>
          </div>
          {onAdvancedErase && (
            <GearButton kind="erase" className="mt-2" onRun={() => onAdvancedErase(selected)} value={eraseWith ?? "flux"} onPick={onEraseWith} />
          )}
          {onRender && (
            <GearButton kind="render" className="ml-2 mt-2" onRun={() => onRender(selected)} value={renderWith ?? "font"} onPick={onRenderWith} codex={renderCodex} onCodex={onRenderCodex} />
          )}
          {onWarp && contents.some((c) => c.sfx && selected.includes(c.id)) && (
            <button type="button" data-warp className="ml-2 mt-2 h-8 rounded-lg border bg-background px-2 text-xs hover:bg-muted" onClick={() => onWarp(selected)} title="Warp and skew every selected sound effect (Photoshop Warp Text)">Warp</button>
          )}
          <button type="button" data-dir className="ml-2 mt-2 h-8 rounded-lg border bg-background px-2 text-xs hover:bg-muted" onClick={() => contents.filter((c) => selected.includes(c.id)).forEach(flip)} title="Switch every selected text between horizontal and vertical (box width and height swap, size kept)">Direction</button>
        </div>
      )}
      </div>
      {openGroup && (
        <div ref={listRef} className="grid gap-1.5 p-2">
          {contents.length === 0 && (
            <div className="flex flex-col items-center gap-1 px-2 py-10 text-center">
              <span className="text-2xl">💬</span>
              <p className="text-sm font-medium text-muted-foreground">No detections</p>
            </div>
          )}
          {contents.map((c) => {
            const picked = selected.includes(c.id), open = picked && selected.length === 1;
            return (
              <div
                key={c.id}
                data-box={c.id}
                onClick={(e) => onSelect(c.id, e.ctrlKey || e.metaKey)}
                className={`cursor-pointer rounded-lg border p-2.5 transition-colors ${
                  picked ? "border-primary bg-accent/60" : "border-border bg-background hover:bg-muted"
                }`}
              >
                {(c.translated ?? c.word)?.trim() ? <p className="text-sm leading-snug">{c.translated ?? c.word}</p> : <p data-box-id className="text-sm leading-snug text-muted-foreground">#{c.id}</p>}   {/* 글이 없는 상자(그렸고 아직 안 읽음)는 상자 번호 (12-02) */}
                {open && (
                  <div className="mt-2 border-t pt-2">
                    <p className="text-[10px] font-medium text-muted-foreground">Source</p>
                    <p className="text-xs text-muted-foreground">{c.word}</p>
                    {c.user && (
                      <div className="mt-2" onClick={(e) => e.stopPropagation()}>
                        <p className="text-[10px] font-medium text-muted-foreground">Style{c.group != null && " (whole linked group)"}</p>
                        <div className="mt-0.5 flex overflow-hidden rounded-lg border text-xs">
                          {([[true, "Auto", "Sound-effect lettering measured from the original"], [false, "Settings", "Font from Settings, original text size"]] as const).map(([sfx, label, tip]) => (
                            <button key={label} type="button" title={tip} className={`flex-1 px-2 py-1 ${!!c.sfx === sfx ? "bg-primary text-primary-foreground" : "hover:bg-muted"}`} onClick={() => onEdit(c.id, { sfx })}>{label}</button>
                          ))}
                        </div>
                      </div>
                    )}
                    <p className="mt-2 text-[10px] font-medium text-muted-foreground">Translation</p>
                    <textarea
                      value={c.translated ?? ""}
                      rows={2}
                      placeholder="Type the translation"
                      onClick={(e) => e.stopPropagation()}
                      onChange={(e) => onEdit(c.id, { translated: e.target.value })}
                      className="mt-0.5 w-full resize-y rounded-md border bg-background px-2 py-1 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/20"
                    />
                    {(() => {
                      //By letter: li = 고른 글자 자리(이 상자일 때만), ov = 그 글자의 지금 서식. 아래 칸들은 li 가 있으면 그 글자에, 없으면 글자 전체에
                      const text = c.translated ?? "";
                      const li = letter?.id === c.id && text[letter.i] ? letter.i : null;
                      const ov = li != null ? charOf(c, li) : undefined;
                      const whole = shownSize(c);
                      const baseColor = c.color_set ?? (c.color && c.color.length === 7 ? c.color : "#000000");
                      const baseStroke = c.stroke_set ?? (c.stroke && c.stroke.length === 7 ? c.stroke : "#ffffff");
                      const edit = (patch: { color_set?: string; stroke_set?: string | null; edge_set?: number; font?: string }) => (li != null && onEditChar ? onEditChar(c.id, li, patch) : onEdit(c.id, patch));
                      return (
                        <>
                          <div className="mt-2 flex items-end gap-2" onClick={(e) => e.stopPropagation()}>
                            {onEditChar && text.trim().length > 1 && (
                              <div className="relative">
                                <button type="button" data-byletter className={`h-8 min-w-[64px] rounded-lg border px-2 text-xs ${li != null ? "border-primary bg-primary text-sm font-semibold text-primary-foreground" : "hover:bg-muted"}`}
                                  onClick={() => (li != null ? setLetter(null) : setLetterMenu(letterMenu === c.id ? null : c.id))}
                                  title={li != null ? "Back to the whole text" : "Style one letter only"}>{li != null ? text[li] : "By letter"}</button>
                                {letterMenu === c.id && li == null && (
                                  <div className="absolute left-0 top-9 z-20 flex max-w-[220px] flex-wrap gap-1 rounded-lg border bg-popover p-1.5 shadow-lg">
                                    {[...text].map((ch, i) => (ch.trim() ? (
                                      <button key={i} type="button" data-letter-chip={i} className="relative h-8 min-w-8 rounded-md border px-1.5 text-sm hover:bg-muted" onClick={() => { setLetter({ id: c.id, i }); setLetterMenu(null); }}>
                                        {ch}{charOf(c, i) && <span className="absolute right-0.5 top-0.5 h-1.5 w-1.5 rounded-full bg-primary" />}
                                      </button>
                                    ) : null))}
                                  </div>
                                )}
                              </div>
                            )}
                            <label>
                              <p className="text-[10px] font-medium text-muted-foreground">Text color</p>
                              <input type="color" value={ov?.color_set ?? baseColor} onChange={(e) => edit({ color_set: e.target.value })} className="h-8 w-12 cursor-pointer rounded-lg border bg-background p-0.5" title="Text color" />
                            </label>
                            <div>
                              <p className="text-[10px] font-medium text-muted-foreground">Outline</p>
                              <OutlinePicker color={typeof ov?.stroke_set === "string" ? ov.stroke_set : baseStroke} edge={ov?.edge_set ?? shownEdge(c)} onColor={(v) => edit({ stroke_set: v })} onEdge={(v) => edit({ edge_set: v })} title="Outline color and thickness" />
                            </div>
                            <div className="min-w-0 flex-1">
                              <p className="text-[10px] font-medium text-muted-foreground">Font</p>
                              <FontPicker inline sample={fontSample} fonts={[PAGE_FONT, ...fonts]} value={ov?.font ? fonts.find((f) => f.family === ov.font) ?? { family: ov.font } : shownFont(c)} onChange={(f) => edit({ font: f === PAGE_FONT ? undefined : f.family })} />
                            </div>
                          </div>
                          <div className="mt-2 flex flex-wrap items-center gap-2" onClick={(e) => e.stopPropagation()}>
                            <label className="w-20">
                              <p className="text-[10px] font-medium text-muted-foreground">Size px</p>
                              <NumInput
                                min={4} max={999} placeholder="auto" value={li != null ? (typeof whole === "number" ? Math.round(whole * (ov?.scale ?? 1)) : "") : whole}
                                onValue={(v) => {
                                  if (li != null && onEditChar) onEditChar(c.id, li, { scale: v && typeof whole === "number" && whole > 0 ? v / whole : undefined });   // 글자 하나: 나머지 글자 대비 배율로 저장
                                  else onEdit(c.id, { size: v });
                                }}
                                className="h-8 w-full rounded-lg border bg-background px-2 text-sm outline-none focus:border-primary"
                              />
                            </label>
                      {(c.move || c.box) && (
                        <button type="button" className="mt-4 h-8 rounded-lg border px-2 text-xs hover:bg-muted" onClick={() => onEdit(c.id, unmoved(c))} title="Put the text back where it was drawn (undo moving and resizing its box)">Unmove</button>
                      )}
                      {onWarp && c.sfx && (
                        <button type="button" data-warp className="mt-4 h-8 rounded-lg border px-2 text-xs hover:bg-muted" onClick={() => onWarp([c.id], li ?? undefined)} title="Warp and skew this sound effect (Photoshop Warp Text)">Warp</button>
                      )}
                      <button type="button" data-dir className="mt-4 h-8 rounded-lg border px-2 text-xs hover:bg-muted" onClick={() => flip(c)} title="Switch this text between horizontal and vertical (box width and height swap, size kept)">Direction</button>
                      {onAdvancedErase && (
                        <GearButton kind="erase" className="mt-4" onRun={() => onAdvancedErase([c.id])} value={eraseWith ?? "flux"} onPick={onEraseWith} />
                      )}
                      {onRender && (
                        <GearButton kind="render" className="mt-4" onRun={() => onRender([c.id])} value={renderWith ?? "font"} onPick={onRenderWith} codex={renderCodex} onCodex={onRenderCodex} />
                      )}
                      {onRemove && (
                        <button type="button" className="mt-4 h-8 rounded-lg border px-2 text-xs text-destructive hover:bg-muted" onClick={() => onRemove(c.id)} title="Remove this box and put the original picture back">Delete</button>
                      )}
                    </div>
                        </>
                      );
                    })()}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
});
