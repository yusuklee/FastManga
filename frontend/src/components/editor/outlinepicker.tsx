import { useEffect, useRef, useState } from "react";
import { HexColorInput, HexColorPicker } from "react-colorful";

const POP_H = 250;   //창 높이 (px, 대략). 아래 자리가 모자라면 버튼 위에 띄운다

//테두리 칸 (11-29): 색 네모를 누르면 바로 아래에 창이 뜬다. 위 = 테두리 색, 아래 = 두께(px, 0 = 테두리 없음). 창 밖을 누르면 닫힌다
export function OutlinePicker({ color, edge, onColor, onEdge, title }: {
  color: string;
  edge: number | "";
  onColor: (c: string) => void;
  onEdge: (v: number | undefined) => void;
  title?: string;
}) {
  const [at, setAt] = useState<{ x: number; y: number } | null>(null);   //창 자리 (화면 좌표). null = 닫힘
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!at) return;
    const close = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setAt(null); };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [at]);
  return (
    <div ref={ref}>
      <button type="button" data-outline title={title} className="block h-8 w-12 rounded-lg border bg-background p-0.5"
        onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); setAt(at ? null : { x: Math.min(r.left, window.innerWidth - 212), y: r.bottom + 4 + POP_H > window.innerHeight ? Math.max(4, r.top - 4 - POP_H) : r.bottom + 4 }); }}>
        <span className={`block h-full w-full rounded-md border ${edge === 0 ? "opacity-30" : ""}`} style={{ background: color }} />
      </button>
      {at && (
        <div data-outline-pop className="fixed z-50 w-[204px] rounded-lg border bg-popover p-2 shadow-lg" style={{ left: at.x, top: at.y }}>
          <HexColorPicker color={color} onChange={onColor} style={{ width: "100%", height: 150 }} />
          <div className="mt-2 flex items-center gap-1 text-xs text-muted-foreground">
            #<HexColorInput color={color} onChange={onColor} className="h-7 w-20 rounded-md border bg-background px-1.5 text-sm text-foreground outline-none focus:border-primary" />
          </div>
          <label className="mt-2 flex items-center gap-1.5 text-xs text-muted-foreground">
            Thickness
            <input type="number" data-edge min={0} max={20} step={0.1} value={edge} onChange={(e) => onEdge(e.target.value === "" ? undefined : Math.max(0, Number(e.target.value)))}
              className="h-7 w-16 rounded-md border bg-background px-1.5 text-sm text-foreground outline-none focus:border-primary" title="Outline thickness (px). 0 = no outline" />
            px
          </label>
        </div>
      )}
    </div>
  );
}
