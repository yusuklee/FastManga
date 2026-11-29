import { useEffect, useRef, useState } from "react";

//뒤틀기·기울기 (11-28 사용자 결정): 포토샵 화면을 그대로 흉내 낸다 (사용자가 익숙하게)
//- 뒤틀기 = "Warp Text" 창 (Style·Horizontal/Vertical·Bend·Horizontal Distortion·Vertical Distortion, OK/Cancel)
//- 기울기 = Ctrl+T 막대의 H·V 기울기 칸 (°). 같은 창 아래에 둔다 (11-28: Skew 버튼을 Warp 에 합침)
//TEXT 목록에서 고른 효과음(하나 또는 여러 개)의 Warp 버튼으로 연다. 바꾸는 대로 그림에 보이고, Cancel 이면 열기 전 값으로
//계산은 sfx.ts (warpBlock). 한글은 한 음절씩, 알파벳은 단어 통째로 건다
export type Warp = { style: string; vertical?: boolean; bend?: number; hdist?: number; vdist?: number; skewH?: number; skewV?: number };
export const NO_WARP: Warp = { style: "none", vertical: false, bend: 0, hdist: 0, vdist: 0, skewH: 0, skewV: 0 };
//걸 것이 없으면 undefined (상자에 안 적는다)
export const cleanWarp = (w: Warp): Warp | undefined => ((w.style !== "none" && w.bend) || w.hdist || w.vdist || w.skewH || w.skewV ? w : undefined);

export const WARP_STYLES: [string, string][] = [
  ["none", "None"], ["arc", "Arc"], ["arcLower", "Arc Lower"], ["arcUpper", "Arc Upper"], ["arch", "Arch"], ["bulge", "Bulge"],
  ["shellLower", "Shell Lower"], ["shellUpper", "Shell Upper"], ["flag", "Flag"], ["wave", "Wave"], ["fish", "Fish"], ["rise", "Rise"],
  ["fisheye", "Fisheye"], ["inflate", "Inflate"], ["squeeze", "Squeeze"], ["twist", "Twist"],
];

//포토샵 대화 상자 색
const PS = { bg: "#535353", text: "#e6e6e6", dim: "#9a9a9a", field: "#3e3e3e", fieldBorder: "#2a2a2a", group: "#6e6e6e", track: "#3a3a3a" };

//Style 목록 옆 작은 그림: 사각형 테두리를 백엔드와 같은 식(Bend 50%)으로 휜 모양
function warpFwd(style: string, b: number, x: number, y: number): [number, number] {
  const one = 1 - x * x;
  switch (style) {
    case "arc": { if (Math.abs(b) < 1e-3) return [x, y]; const t = (b * Math.PI) / 3, r = 1 / t - y, th = x * t; return [r * Math.sin(th), 1 / t - r * Math.cos(th)]; }
    case "arcLower": return [x, y + b * 0.6 * one * (y + 1) / 2];
    case "arcUpper": return [x, y - b * 0.6 * one * (1 - y) / 2];
    case "arch": return [x, y - b * 0.6 * one];
    case "bulge": return [x, y + b * 0.5 * one * y];
    case "shellLower": { const w = (y + 1) / 2; return [x * (1 - b * 0.3 * w), y + b * 0.6 * one * w]; }
    case "shellUpper": { const w = (1 - y) / 2; return [x * (1 - b * 0.3 * w), y - b * 0.6 * one * w]; }
    case "flag": return [x, y + b * 0.4 * Math.sin(Math.PI * x)];
    case "wave": return [x + b * 0.15 * Math.sin(Math.PI * y), y + b * 0.35 * Math.sin(Math.PI * x)];
    case "fish": return [x, y * (1 + b * 0.5 * Math.cos((Math.PI * x) / 2)) + b * 0.2 * Math.sin(Math.PI * x)];
    case "rise": return [x, y - b * 0.5 * Math.sin((Math.PI * x) / 2)];
    case "fisheye": { const k = 1 + b * 0.5 * Math.min(1, Math.max(0, 1 - (x * x + y * y) / 2)); return [x * k, y * k]; }
    case "inflate": return [x * (1 + b * 0.35 * (1 - y * y)), y * (1 + b * 0.35 * one)];
    case "squeeze": return [x * (1 - b * 0.35 * (1 - y * y)), y * (1 + b * 0.35 * one)];
    case "twist": { const a = ((b * Math.PI) / 3) * Math.min(1, Math.max(0, 1 - Math.hypot(x, y) / 1.5)); return [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)]; }
  }
  return [x, y];
}
function StyleIcon({ style }: { style: string }) {
  if (style === "none") return <span className="inline-block h-[14px] w-[18px]" />;
  const pts: [number, number][] = [];
  const n = 12;
  for (let i = 0; i <= n; i++) pts.push(warpFwd(style, 0.6, -1 + (2 * i) / n, -1));
  for (let i = 0; i <= n; i++) pts.push(warpFwd(style, 0.6, 1, -1 + (2 * i) / n));
  for (let i = n; i >= 0; i--) pts.push(warpFwd(style, 0.6, -1 + (2 * i) / n, 1));
  for (let i = n; i >= 0; i--) pts.push(warpFwd(style, 0.6, -1, -1 + (2 * i) / n));
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  const x0 = Math.min(...xs), y0 = Math.min(...ys), s = Math.max(Math.max(...xs) - x0, Math.max(...ys) - y0) || 1;
  const d = pts.map(([x, y], i) => `${i ? "L" : "M"}${(1 + ((x - x0) / s) * 16).toFixed(1)},${(1 + ((y - y0) / s) * 12).toFixed(1)}`).join(" ") + " Z";
  return <svg width="18" height="14" viewBox="0 0 18 14" className="shrink-0"><path d={d} fill="none" stroke={PS.text} strokeWidth="1.1" /></svg>;
}

//포토샵 값 칸: +50, 0, -100 처럼 + 를 붙여 보여 준다. 입력은 숫자로
function PsNumber({ value, min, max, disabled, decimals = 0, onChange, width = 44 }: { value: number; min: number; max: number; disabled?: boolean; decimals?: number; onChange: (v: number) => void; width?: number }) {
  const show = (v: number) => (decimals ? v.toFixed(decimals) : v > 0 ? `+${v}` : `${v}`);
  const [text, setText] = useState(show(value));
  useEffect(() => setText(show(value)), [value]);
  const commit = (t: string) => { const v = Number(t.replace("+", "")); if (Number.isFinite(v)) onChange(Math.max(min, Math.min(max, decimals ? Math.round(v * 100) / 100 : Math.round(v)))); else setText(show(value)); };
  return (
    <input value={text} disabled={disabled} onChange={(e) => { setText(e.target.value); const v = Number(e.target.value.replace("+", "")); if (e.target.value.trim() !== "" && e.target.value !== "-" && Number.isFinite(v)) onChange(Math.max(min, Math.min(max, v))); }}
      onBlur={(e) => commit(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") commit((e.target as HTMLInputElement).value); }}
      style={{ width, background: PS.field, borderColor: PS.fieldBorder, color: disabled ? PS.dim : PS.text }} className="h-[22px] rounded-[2px] border px-1.5 text-right text-[12px] outline-none focus:border-[#4a8fe7]" />
  );
}

//포토샵 막대: 가는 줄 위의 흰 집 모양 손잡이
function PsSlider({ value, min, max, disabled, onChange }: { value: number; min: number; max: number; disabled?: boolean; onChange: (v: number) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const at = (clientX: number) => { const r = ref.current!.getBoundingClientRect(); onChange(Math.round(min + Math.max(0, Math.min(1, (clientX - r.left) / r.width)) * (max - min))); };
  const pct = ((value - min) / (max - min)) * 100;
  return (
    <div ref={ref} className={`relative mx-[5px] mt-[6px] h-[14px] ${disabled ? "pointer-events-none opacity-40" : "cursor-pointer"}`}
      onPointerDown={(e) => { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); at(e.clientX); }} onPointerMove={(e) => { if (e.buttons & 1) at(e.clientX); }}>
      <div className="absolute inset-x-0 top-[3px] h-[3px] rounded-full" style={{ background: PS.track, boxShadow: "inset 0 1px 0 #2a2a2a" }} />
      <svg width="11" height="12" viewBox="0 0 11 12" className="absolute top-[1px]" style={{ left: `calc(${pct}% - 5.5px)` }}><path d="M0.5,4.5 L5.5,0.5 L10.5,4.5 L10.5,11.5 L0.5,11.5 Z" fill="#f2f2f2" stroke="#1e1e1e" strokeWidth="1" /></svg>
    </div>
  );
}

function PsButton({ children, primary, onClick }: { children: React.ReactNode; primary?: boolean; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} style={{ color: PS.text, borderColor: primary ? "#d8d8d8" : "#a0a0a0", borderWidth: primary ? 2 : 1 }} className="h-[26px] w-[74px] rounded-full bg-transparent text-[12px] outline-none ring-0 hover:bg-white/10 focus:outline-none focus-visible:outline-none">{children}</button>
  );
}

//Esc = Cancel, Enter = OK (숫자 칸에서 누른 Enter 는 그 칸 값만 넣는다)
function useOkCancelKeys(onOk: () => void, onCancel: () => void) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onCancel(); else if (e.key === "Enter" && (e.target as HTMLElement)?.tagName !== "INPUT") onOk(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onOk, onCancel]);
}

export function WarpDialog({ value, count, onChange, onOk, onCancel }: {
  value: Warp;
  count: number;   //걸 효과음 수 (제목 옆에 보인다)
  onChange: (w: Warp) => void;
  onOk: () => void;
  onCancel: () => void;
}) {
  useOkCancelKeys(onOk, onCancel);
  const [open, setOpen] = useState(false);
  const w = { ...NO_WARP, ...value };
  const set = (patch: Partial<Warp>) => onChange({ ...w, ...patch });
  const off = w.style === "none";   //포토샵처럼 Style 이 None 이면 나머지 칸은 흐리게
  const row = (label: string, key: "bend" | "hdist" | "vdist") => (
    <div className="mt-[10px]">
      <div className="flex items-center justify-between" style={{ color: off ? PS.dim : PS.text }}>
        <span>{label}:</span>
        <span className="flex items-center gap-1.5"><PsNumber value={w[key]!} min={-100} max={100} disabled={off} onChange={(v) => set({ [key]: v })} /><span className="w-3">%</span></span>
      </div>
      <PsSlider value={w[key]!} min={-100} max={100} disabled={off} onChange={(v) => set({ [key]: v })} />
    </div>
  );
  const current = WARP_STYLES.find(([id]) => id === w.style) ?? WARP_STYLES[0];
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/20" onMouseDown={onCancel}>
      <div data-warp-dialog className="w-[372px] select-none overflow-hidden rounded-[4px] text-[12px] shadow-[0_8px_32px_rgba(0,0,0,0.45)] ring-1 ring-black/40" style={{ fontFamily: "'Segoe UI', system-ui, sans-serif" }} onMouseDown={(e) => e.stopPropagation()}>
        <div className="flex h-[30px] items-center justify-between bg-[#f3f3f3] pl-3 text-[12px] text-black">
          <span>Warp Text{count > 1 ? ` (${count})` : ""}</span>
          <button className="flex h-full w-[44px] items-center justify-center text-[15px] hover:bg-[#e81123] hover:text-white" onClick={onCancel} title="Cancel">✕</button>
        </div>
        <div className="flex gap-[14px] px-[14px] pb-[16px] pt-[14px]" style={{ background: PS.bg, color: PS.text }}>
          <div className="min-w-0 flex-1 rounded-[3px] border px-[14px] pb-[12px] pt-[12px]" style={{ borderColor: PS.group }}>
            <div className="relative flex items-center gap-2">
              <span className="w-[42px] text-right">Style:</span>
              <button type="button" onClick={() => setOpen(!open)} className="flex h-[22px] flex-1 items-center gap-1.5 rounded-[2px] border px-1.5 text-left" style={{ background: PS.field, borderColor: PS.fieldBorder }}>
                <StyleIcon style={current[0]} /><span className="flex-1 truncate">{current[1]}</span><span className="text-[9px]" style={{ color: PS.dim }}>▼</span>
              </button>
              {open && (
                <div className="absolute left-[50px] right-0 top-[24px] z-10 max-h-[260px] overflow-y-auto rounded-[2px] border py-[2px] shadow-lg" style={{ background: "#3a3a3a", borderColor: "#202020" }}>
                  {WARP_STYLES.map(([id, name]) => (
                    <div key={id} className={`flex cursor-default items-center gap-2 px-2 py-[3px] ${id === w.style ? "bg-[#4a8fe7] text-white" : "hover:bg-[#4a8fe7]/60"}`} onClick={() => { set({ style: id }); setOpen(false); }}>
                      <StyleIcon style={id} />{name}
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div className="mt-[12px] flex justify-center gap-7" style={{ color: off ? PS.dim : PS.text }}>
              {([["Horizontal", false], ["Vertical", true]] as [string, boolean][]).map(([name, v]) => (
                <label key={name} className="flex items-center gap-1.5">
                  <span className="flex h-[13px] w-[13px] items-center justify-center rounded-full border" style={{ borderColor: off ? "#777" : "#cfcfcf", background: PS.field }}>{!!w.vertical === v && <span className="h-[7px] w-[7px] rounded-full" style={{ background: off ? "#888" : "#f0f0f0" }} />}</span>
                  <input type="radio" className="hidden" disabled={off} checked={!!w.vertical === v} onChange={() => set({ vertical: v })} />{name}
                </label>
              ))}
            </div>
            {row("Bend", "bend")}
            {row("Horizontal Distortion", "hdist")}
            {row("Vertical Distortion", "vdist")}
            <div className="mt-[14px] flex items-center justify-between border-t pt-[10px]" style={{ borderColor: PS.group }}>
              <span>Skew:</span>
              <span className="flex items-center gap-1.5">H: <PsNumber value={w.skewH!} min={-60} max={60} decimals={2} width={58} onChange={(v) => set({ skewH: v })} />°</span>
              <span className="flex items-center gap-1.5">V: <PsNumber value={w.skewV!} min={-60} max={60} decimals={2} width={58} onChange={(v) => set({ skewV: v })} />°</span>
            </div>
          </div>
          <div className="flex shrink-0 flex-col gap-[10px] pt-[2px]">
            <PsButton primary onClick={onOk}>OK</PsButton>
            <PsButton onClick={onCancel}>Cancel</PsButton>
          </div>
        </div>
      </div>
    </div>
  );
}
