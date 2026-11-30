import { memo, useEffect, useRef, useState } from "react";
import { charOf, type CharStyle, type Content, type FontChoice } from "../../Project";
import { FontPicker } from "./fontpicker";
import { OutlinePicker } from "./outlinepicker";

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
  onRestore,
  onAdvancedErase,
  onWarp,
  onEditChar,
  current,
  onCollapse,
}: {
  contents: Content[];
  fonts: FontChoice[]; //상자별 폰트 선택지 (번역 언어의 폰트 묶음)
  fontSample?: string; //폰트 목록의 견본 글
  selected: number[]; //고른 상자들. 하나면 그 항목이 펼쳐지고, 여럿이면 표시만 된다
  onSelect: (id: number, add: boolean) => void; //add = Ctrl+클릭 (고른 것에 넣거나 빼기)
  onSelectAll: (ids: number[]) => void; //한 번에 고르기 (All / Text / Sound Effect 버튼)
  onEditMany: (ids: number[], patch: Partial<Content>) => void; //고른 여러 상자의 서식을 한 번에 바꾸기
  onEdit: (id: number, patch: Partial<Content>) => void; //번역문·폰트·크기 직접 고치기 → 그림·내보내기에 반영
  onRemove?: (id: number) => void; //상자 지우기 (오탐)
  onRestore?: (id: number) => void; //원상복구: 그 자리를 원문으로 되돌리고 상자를 뺀다
  onAdvancedErase?: (ids: number[]) => void; //고급 지우기: 고른 상자를 FLUX.3 Klein 으로 다시 지운다 (느리지만 그림 위 글자를 더 깨끗이)
  onWarp?: (ids: number[], letter?: number) => void; //뒤틀기·기울기 창 (효과음만). letter: By letter 로 고른 글자 자리
  onEditChar?: (id: number, index: number, patch: Partial<CharStyle>) => void; //글자 하나의 서식 (By letter)
  current?: Map<number, { font?: string; size?: number; edge?: number; cx: number; cy: number; w: number; h: number; v?: boolean; box?: number[] }>; //지금 그려진 폰트·크기·테두리 두께·자리·세로쓰기 (Font·Size px·두께 칸, Direction 버튼)
  onCollapse?: () => void; //패널 접기 (VS Code 사이드바처럼)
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
        <button onClick={() => setOpenGroup(!openGroup)} className="flex h-full flex-1 items-center gap-2 px-3 hover:bg-muted">
          <span className="text-[9px]">{openGroup ? "▼" : "▶"}</span>
          <span>TEXT</span>
          <span className="rounded-full bg-muted px-2 py-0.5 text-[10px]">{contents.length}</span>
        </button>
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
              <input type="number" min={4} max={999} placeholder="auto" value={shownSize(first)} onChange={(e) => onEditMany(selected, { size: e.target.value ? Math.max(4, Number(e.target.value)) : undefined })} className="h-8 w-full rounded-lg border bg-background px-2 text-sm outline-none focus:border-primary" />
            </label>
          </div>
          {onAdvancedErase && (
            <button type="button" data-advanced-erase className="mt-2 h-8 rounded-lg border bg-background px-2 text-xs hover:bg-muted" onClick={() => onAdvancedErase(selected)} title="Erase every selected text again with FLUX.3 Klein (slow, cleaner over artwork)">Advanced erase</button>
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
                <p className="text-sm leading-snug">{c.translated ?? c.word}</p>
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
                          <div className="mt-2 flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
                            <label className="w-20">
                              <p className="text-[10px] font-medium text-muted-foreground">Size px</p>
                              <input
                                type="number" min={4} max={999} placeholder="auto" value={li != null ? (typeof whole === "number" ? Math.round(whole * (ov?.scale ?? 1)) : "") : whole}
                                onChange={(e) => {
                                  const v = e.target.value ? Math.max(4, Number(e.target.value)) : undefined;
                                  if (li != null && onEditChar) onEditChar(c.id, li, { scale: v && typeof whole === "number" && whole > 0 ? v / whole : undefined });   // 글자 하나: 나머지 글자 대비 배율로 저장
                                  else onEdit(c.id, { size: v });
                                }}
                                className="h-8 w-full rounded-lg border bg-background px-2 text-sm outline-none focus:border-primary"
                              />
                            </label>
                      {(c.move || c.box) && (
                        <button type="button" className="mt-4 h-8 rounded-lg border px-2 text-xs hover:bg-muted" onClick={() => onEdit(c.id, { move: undefined, box: undefined, rotate_set: undefined })} title="Put the text back where it was drawn (undo moving and resizing its box)">Unmove</button>
                      )}
                      {onWarp && c.sfx && (
                        <button type="button" data-warp className="mt-4 h-8 rounded-lg border px-2 text-xs hover:bg-muted" onClick={() => onWarp([c.id], li ?? undefined)} title="Warp and skew this sound effect (Photoshop Warp Text)">Warp</button>
                      )}
                      <button type="button" data-dir className="mt-4 h-8 rounded-lg border px-2 text-xs hover:bg-muted" onClick={() => flip(c)} title="Switch this text between horizontal and vertical (box width and height swap, size kept)">Direction</button>
                      {onAdvancedErase && (
                        <button type="button" data-advanced-erase className="mt-4 h-8 rounded-lg border px-2 text-xs hover:bg-muted" onClick={() => onAdvancedErase([c.id])} title="Erase this text again with FLUX.3 Klein (slow, cleaner over artwork)">Advanced erase</button>
                      )}
                      {onRestore && (
                        <button type="button" className="mt-4 h-8 rounded-lg border px-2 text-xs hover:bg-muted" onClick={() => onRestore(c.id)} title="Put the original text back here">Reset</button>
                      )}
                      {onRemove && (
                        <button type="button" className="mt-4 h-8 rounded-lg border px-2 text-xs text-destructive hover:bg-muted" onClick={() => onRemove(c.id)} title="Remove this box">Delete</button>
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
