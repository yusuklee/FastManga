//효과음 그리기 (11-28 사용자 결정): 백엔드는 원본에서 잰 값(look)만 주고, 그리기는 화면이 한다. 고치면 바로 다시 그린다
//예전 백엔드 Process/sfx_style.py 의 그리기를 그대로 옮겼다: 글자를 EM 크기로 하나씩 그려 쌓고(text_block) → 늘이기·기울이기·회전 → 상자에 맞춰 줄이고 테두리·글자색을 칠한다
import type { CharStyle, Content } from "../../Project";
import type { Warp } from "./warpdialog";
import { artOf, contrast, rotBounds, type Frame } from "./render";

//백엔드 /sfx_measure 가 잰 값. keep = 그릴 상자 (중복 상자·글자를 못 잰 상자는 false), color = 글자색, tilt = 회전(도, 반시계 +), stretch = 늘이기(세로/가로),
//cap = 원본 글자 크기(px), rect = 글자 마스크를 감싸는 직사각형 [가운데 x, 가운데 y, 가로, 세로] (사람이 그린 상자만), area = 글자 넓이 (이은 상자의 폰트), k = 잴 때의 상자 (바뀌면 다시 잰다)
export type Look = { keep: boolean; color?: string; tilt?: number; stretch?: number; cap?: number; rect?: number[] | null; area?: number; k?: string };

const EM = 240;            // 글자를 이 크기(폰트 px)로 그려 조립한 뒤 상자에 맞게 줄인다
const SYM = 0.5;           // ♡·!·? 크기
const SHIFT = [0, 0.16];   // 첫 글자·나머지 글자를 옆으로 어긋나게 (EM 대비, 세로쓰기면 + 가 오른쪽)
const GAP = 0, SYM_GAP = 0.08;   // 글자 사이, ♡ 앞 (붙으면 작게 줄였을 때 「아♡」가 「앙」처럼 보인다)
const SMALL = 0.9;         // 둘째 글자부터의 크기 비율
const SYMS = "♡♥!?";
const HEART = "Malgun Gothic";   // ♡ 는 폰트마다 모양이 달라서 하나로
const isHangul = (ch: string) => ch >= "가" && ch <= "힣";

//글자 덩어리: 색 묶음마다 캔버스 한 장 (흰 글자, 알파가 잉크). 보통 한 장, 글자별 색(By letter)이 있으면 여러 장이고 같은 자리·같은 변환을 거친다
type Block = { w: number; h: number; layers: HTMLCanvasElement[] };
const canvas = (w: number, h: number) => { const c = document.createElement("canvas"); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };
const g2 = (c: HTMLCanvasElement) => c.getContext("2d", { willReadFrequently: true })!;
const blank = (w: number, h: number, n: number): Block => ({ w: Math.max(1, Math.round(w)), h: Math.max(1, Math.round(h)), layers: Array.from({ length: n }, () => canvas(w, h)) });

function crop(b: Block): Block {   // 잉크(알파 > 8)만 남긴다
  let x0 = b.w, y0 = b.h, x1 = -1, y1 = -1;
  for (const l of b.layers) {
    const d = g2(l).getImageData(0, 0, b.w, b.h).data;
    for (let i = 3, p = 0; i < d.length; i += 4, p++) {
      if (d[i] <= 8) continue;
      const x = p % b.w, y = (p - x) / b.w;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
  }
  if (x1 < 0) return b;
  const out = blank(x1 + 1 - x0, y1 + 1 - y0, b.layers.length);
  b.layers.forEach((l, i) => g2(out.layers[i]).drawImage(l, -x0, -y0));
  return out;
}
const paste = (dst: Block, src: Block, x: number, y: number) => src.layers.forEach((l, i) => g2(dst.layers[i]).drawImage(l, x, y));
function resize(b: Block, w: number, h: number): Block {
  const out = blank(w, h, b.layers.length);
  b.layers.forEach((l, i) => { const x = g2(out.layers[i]); x.imageSmoothingQuality = "high"; x.drawImage(l, 0, 0, out.w, out.h); });
  return out;
}
const fontLoaded = (family: string) => document.fonts.check(`${EM}px "${family}"`);

//폰트에 그 글자가 있는지: 그 폰트로 그린 것과 대신 쓰는 폰트로 그린 것이 픽셀까지 같으면 없는 것 (폰트에 없으면 브라우저가 대신 쓰는 폰트로 그린다)
const coverage = new Map<string, boolean>();
function hasChar(family: string, ch: string) {
  const key = `${family}|${ch}`;
  const hit = coverage.get(key);
  if (hit !== undefined) return hit;
  const draw = (spec: string) => {
    const c = canvas(64, 64), x = g2(c);
    x.font = spec;
    x.fillText(ch, 8, 44);   // 기준선(alphabetic)에 놓는다: middle 은 첫 폰트 기준으로 잡혀 대신 쓴 글자도 자리가 달라진다
    return x.getImageData(0, 0, 64, 64).data;
  };
  const a = draw(`48px "${family}", sans-serif`), b = draw("48px sans-serif");
  const has = a.some((v, i) => v !== b[i]);
  if (fontLoaded(family)) coverage.set(key, has);
  return has;
}

//글자 하나를 EM 크기로 그려 잉크만 잘라낸 것
const glyphs = new Map<string, Block>();
function glyph(family: string, ch: string): Block {
  const fam = "♡♥".includes(ch) ? HEART : family, key = `${fam}\u0000${ch}`;
  const hit = glyphs.get(key);
  if (hit) return hit;
  const c = canvas(EM * 2, EM * 2), x = g2(c);
  x.font = `${EM}px "${fam}", "Nanum Gothic", "Malgun Gothic", sans-serif`;   // 폰트에 없는 기호는 나눔고딕 것
  x.fillStyle = "#fff";
  x.textAlign = "center";
  x.textBaseline = "middle";
  x.fillText(ch, EM, EM);
  const g = crop({ w: c.width, h: c.height, layers: [c] });
  if (fontLoaded(fam)) glyphs.set(key, g);   // 폰트가 아직 안 왔으면 기억하지 않는다 (다른 폰트로 그려졌다)
  return g;
}

//뒤틀기·기울기 (11-28): 포토샵 "텍스트 뒤틀기"(Style·가로/세로·Bend·가로 왜곡·세로 왜곡)와 Ctrl+T 기울이기(H·V 각도)를 흉내 낸다. 한글은 한 음절씩, 알파벳은 단어 통째로
//w = [style, vertical, bend, hdist, vdist, skewH, skewV]: bend·hdist·vdist 는 -100~100(%), skew 는 도. 글자 덩어리를 -1~1 로 놓고 아래 식으로 옮긴다
type W7 = [string, boolean, number, number, number, number, number];
function warpOf(wp?: Warp): W7 | null {
  if (!wp) return null;
  const w: W7 = [wp.style || "none", !!wp.vertical, wp.bend || 0, wp.hdist || 0, wp.vdist || 0, wp.skewH || 0, wp.skewV || 0];
  return (w[0] !== "none" && w[2]) || w[3] || w[4] || w[5] || w[6] ? w : null;
}
function warpFwd(style: string, b: number, x: number, y: number): [number, number] {
  const one = 1 - x * x, PI = Math.PI;
  switch (style) {
    case "arc": {   // 부채꼴: 세로획이 한 점을 향해 모인다. 가운데 줄의 길이(2)를 지키는 반지름
      if (Math.abs(b) <= 1e-3) return [x, y];
      const t = (b * PI) / 3, r = 1 / t - y, th = x * t;
      return [r * Math.sin(th), 1 / t - r * Math.cos(th)];
    }
    case "arcLower": return [x, y + b * 0.6 * one * (y + 1) / 2];
    case "arcUpper": return [x, y - b * 0.6 * one * (1 - y) / 2];
    case "arch": return [x, y - b * 0.6 * one];
    case "bulge": return [x, y + b * 0.5 * one * y];
    case "shellLower": { const w = (y + 1) / 2; return [x * (1 - b * 0.3 * w), y + b * 0.6 * one * w]; }
    case "shellUpper": { const w = (1 - y) / 2; return [x * (1 - b * 0.3 * w), y - b * 0.6 * one * w]; }
    case "flag": return [x, y + b * 0.4 * Math.sin(PI * x)];
    case "wave": return [x + b * 0.15 * Math.sin(PI * y), y + b * 0.35 * Math.sin(PI * x)];
    case "fish": return [x, y * (1 + b * 0.5 * Math.cos((PI * x) / 2)) + b * 0.2 * Math.sin(PI * x)];
    case "rise": return [x, y - b * 0.5 * Math.sin((PI * x) / 2)];
    case "fisheye": { const k = 1 + b * 0.5 * Math.min(1, Math.max(0, 1 - (x * x + y * y) / 2)); return [x * k, y * k]; }
    case "inflate": return [x * (1 + b * 0.35 * (1 - y * y)), y * (1 + b * 0.35 * one)];
    case "squeeze": return [x * (1 - b * 0.35 * (1 - y * y)), y * (1 + b * 0.35 * one)];
    case "twist": { const a = ((b * PI) / 3) * Math.min(1, Math.max(0, 1 - Math.sqrt(x * x + y * y) / 1.5)); return [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)]; }
  }
  return [x, y];
}
function warpFull(w: W7, x: number, y: number): [number, number] {
  const [style, vertical, bend, hd, vd, sh, sv] = w;
  if (vertical) [x, y] = [y, x];   // 세로: 같은 모양을 옆으로 눕혀서 건다
  [x, y] = warpFwd(style, bend / 100, x, y);
  if (vertical) [x, y] = [y, x];
  if (hd) y = y * (1 + (hd / 100) * 0.5 * x);   // 가로 왜곡 (원근. -100 이면 왼쪽이 크다)
  if (vd) x = x * (1 + (vd / 100) * 0.5 * y);   // 세로 왜곡
  if (sh) x = x - Math.tan((sh * Math.PI) / 180) * y;   // 가로 기울기: + 면 위가 오른쪽으로
  if (sv) y = y + Math.tan((sv * Math.PI) / 180) * x;   // 세로 기울기: - 면 오른쪽이 올라간다
  return [x, y];
}
//글자 그림 하나를 뒤틀고 기울인다. 결과 픽셀마다 원래 자리를 거꾸로 찾는다 (뉴턴법, 반 해상도로 찾고 키움)
function warpBlock(b: Block, w: W7 | null): Block {
  if (!w) return b;
  const H = b.h, Wd = b.w, hx = Wd / 2, hy = H / 2;
  let fx0 = Infinity, fy0 = Infinity, fx1 = -Infinity, fy1 = -Infinity;
  for (let i = 0; i < 25; i++) for (let j = 0; j < 25; j++) {
    const [fx, fy] = warpFull(w, -1 + (2 * j) / 24, -1 + (2 * i) / 24);
    fx0 = Math.min(fx0, fx); fx1 = Math.max(fx1, fx); fy0 = Math.min(fy0, fy); fy1 = Math.max(fy1, fy);
  }
  const pad = 0.06, x0 = fx0 - pad, y0 = fy0 - pad;
  const W2 = Math.floor((fx1 + pad - x0) * hx) + 2, H2 = Math.floor((fy1 + pad - y0) * hy) + 2;
  const gw = Math.ceil(W2 / 2), gh = Math.ceil(H2 / 2), mx = new Float32Array(gw * gh), my = new Float32Array(gw * gh), e = 1e-3;
  for (let gy = 0; gy < gh; gy++) for (let gx = 0; gx < gw; gx++) {
    const px = (gx * 2) / hx + x0, py = (gy * 2) / hy + y0;
    let qx = px, qy = py;
    for (let it = 0; it < 14; it++) {
      const [fx, fy] = warpFull(w, qx, qy), [ax, ay] = warpFull(w, qx + e, qy), [bx, by] = warpFull(w, qx, qy + e);
      const j11 = (ax - fx) / e, j21 = (ay - fy) / e, j12 = (bx - fx) / e, j22 = (by - fy) / e;
      let det = j11 * j22 - j12 * j21;
      if (Math.abs(det) < 1e-6) det = 1e-6;
      const rx = fx - px, ry = fy - py;
      qx -= Math.min(0.5, Math.max(-0.5, (j22 * rx - j12 * ry) / det));
      qy -= Math.min(0.5, Math.max(-0.5, (-j21 * rx + j11 * ry) / det));
    }
    mx[gy * gw + gx] = (qx + 1) * hx;
    my[gy * gw + gx] = (qy + 1) * hy;
  }
  const src = g2(b.layers[0]).getImageData(0, 0, Wd, H).data;
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= Wd || y >= H ? 0 : src[(y * Wd + x) * 4 + 3]);
  const lerp = (m: Float32Array, x: number, y: number) => {   // 반 해상도 지도를 키워 읽는다
    const u = Math.min(gw - 1, x / 2), v = Math.min(gh - 1, y / 2), i = Math.floor(u), j = Math.floor(v), a = u - i, c = v - j;
    const i1 = Math.min(gw - 1, i + 1), j1 = Math.min(gh - 1, j + 1);
    return (m[j * gw + i] * (1 - a) + m[j * gw + i1] * a) * (1 - c) + (m[j1 * gw + i] * (1 - a) + m[j1 * gw + i1] * a) * c;
  };
  const out = canvas(W2, H2), x = g2(out), img = x.createImageData(W2, H2), d = img.data;
  for (let y = 0; y < H2; y++) for (let X = 0; X < W2; X++) {
    const sx = lerp(mx, X, y), sy = lerp(my, X, y), ix = Math.floor(sx), iy = Math.floor(sy), a = sx - ix, c = sy - iy;
    const v = (at(ix, iy) * (1 - a) + at(ix + 1, iy) * a) * (1 - c) + (at(ix, iy + 1) * (1 - a) + at(ix + 1, iy + 1) * a) * c;
    const p = (y * W2 + X) * 4;
    d[p] = d[p + 1] = d[p + 2] = 255;
    d[p + 3] = v;
  }
  x.putImageData(img, 0, 0);
  return crop({ w: W2, h: H2, layers: [out] });
}

//글자별 서식 (By letter): 줄마다 글자마다 [폰트 또는 null(전체 값), 크기 배율, 뒤틀기 또는 null(전체 값)·"off"(없음), 색 묶음 번호]
type Per = [string | null, number, W7 | null | "off", number][][];
type St = { font: string; skew: number; small: number; stretch: number; color: string; outline: string | null; edge?: number; cap: number; size?: number; warp: W7 | null; line?: string; per?: Per | null; groups?: Grp[] | null; dir?: "h" | "v" };
//세로쓰기인가: Direction 으로 정했으면 그대로 (11-29), 아니면 자리가 세로로 길고 한 줄에 두 글자 이상일 때 (알파벳 한 줄은 늘 가로)
const isVert = (st: St, lines: string[][], rw: number, rh: number) => (st.dir ? st.dir === "v" : !st.line && rh > rw * 1.1 && Math.max(...lines.map((l) => l.length)) > 1);
//색 묶음: [글자색, 테두리색 또는 null, 그 글자의 테두리 두께(px) 또는 null(상자 값)]
type Grp = [string, string | null, number | null];

//글자 줄들을 한 덩어리로. 세로쓰기는 첫 줄이 오른쪽. 길이는 (줄 방향 along, 옆 방향 across) 로 다뤄 가로·세로를 같은 코드로
function textBlock(family: string, lines: string[][], vertical: boolean, small: number, warp: W7 | null, per: Per | null): Block {
  const G = per ? 1 + Math.max(...per.flat().map((g) => g[3])) : 1;
  const size = (b: Block) => (vertical ? [b.h, b.w] : [b.w, b.h]);
  const make = (along: number, across: number) => (vertical ? blank(across, along, G) : blank(along, across, G));
  const put = (dst: Block, src: Block, along: number, across: number) => (vertical ? paste(dst, src, across, along) : paste(dst, src, along, across));
  let blocks = lines.map((line, li) => {
    const cells = line.map((ch, i) => {
      const [name, sc, w0, grp] = per ? per[li][i] : [null, 1, null, 0];
      const k = (SYMS.includes(ch) ? SYM : i === 0 ? 1 : small) * sc;
      let g = warpBlock(glyph(name ?? family, ch), w0 === null ? warp : w0 === "off" ? null : w0);
      g = resize(g, Math.max(1, Math.floor(g.w * k)), Math.max(1, Math.floor(g.h * k)));
      return G > 1 ? { w: g.w, h: g.h, layers: Array.from({ length: G }, (_, j) => (j === grp ? g.layers[0] : canvas(g.w, g.h))) } : g;   // 그 글자의 색 묶음 칸에만
    });
    const across = Math.max(...cells.map((c) => size(c)[1])) + EM;
    const gaps = [0, ...line.slice(1).map((ch) => (SYMS.includes(ch) ? SYM_GAP : GAP) * EM)];
    const a = make(Math.floor(cells.reduce((s, c) => s + size(c)[0], 0) + gaps.reduce((s, v) => s + v, 0)) + EM, across);
    let pos = EM / 2;
    cells.forEach((c, i) => {
      pos += gaps[i];
      const off = cells.length > 1 ? SHIFT[Math.min(i, 1)] * EM : 0;
      put(a, c, Math.floor(pos), Math.floor((across - size(c)[1]) / 2 + off));
      pos += size(c)[0];
    });
    return crop(a);
  });
  if (vertical) blocks = blocks.reverse();
  const sep = Math.floor(EM * 0.15);
  const out = make(Math.max(...blocks.map((b) => size(b)[0])), blocks.reduce((s, b) => s + size(b)[1], 0) + sep * (blocks.length - 1));
  let pos = 0;
  for (const b of blocks) {
    put(out, b, 0, pos);
    pos += size(b)[1] + sep;
  }
  return out;
}

//늘이기(stretch: 세로/가로, 1 보다 크면 길쭉하게), 기울이기(skew: 음수면 위가 오른쪽), 회전(rot: 줄 전체를 돌림, 반시계 +)
function shearRotate(b: Block, skew: number, rot: number, stretch: number): Block {
  const n = b.layers.length;
  if (Math.abs(stretch - 1) > 0.01) {
    const r = Math.sqrt(stretch);
    b = resize(b, Math.max(1, Math.floor(b.w / r)), Math.max(1, Math.floor(b.h * r)));
  }
  const p = blank(b.w + 2 * EM, b.h + 2 * EM, n);
  paste(p, b, EM, EM);
  b = p;
  if (skew) {
    const o = blank(b.w, b.h, n);
    o.layers.forEach((l, i) => { const x = g2(l); x.setTransform(1, 0, skew, 1, (-skew * b.h) / 2, 0); x.drawImage(b.layers[i], 0, 0); });
    b = o;
  }
  if (Math.abs(rot) > 0.5) {
    const t = (rot * Math.PI) / 180, c = Math.abs(Math.cos(t)), s = Math.abs(Math.sin(t));
    const o = blank(Math.ceil(b.w * c + b.h * s), Math.ceil(b.w * s + b.h * c), n);
    o.layers.forEach((l, i) => { const x = g2(l); x.translate(o.w / 2, o.h / 2); x.rotate(-t); x.drawImage(b.layers[i], -b.w / 2, -b.h / 2); });
    b = o;
  }
  return crop(b);
}

//알파벳·키릴 문자의 효과음: 단어를 한 줄로 그린 덩어리 (실제 번역판은 단어를 가로 한 줄로 쓴다)
//text 에 \n 이 있으면 (12-03, 손잡이로 자리를 정한 상자의 줄바꿈) 줄마다 가운데 맞춰 위아래로 쌓는다
function wordBlock(family: string, text: string, skew: number, rot: number, stretch: number, warp: W7 | null): Block {
  const spec = `${EM}px "${family}", sans-serif`, m = g2(canvas(1, 1));
  m.font = spec;
  const rows = text.split("\n"), step = EM * 1.05, wmax = Math.max(...rows.map((r) => m.measureText(r).width));
  const c = canvas(wmax + EM * 2, EM * 2 + step * (rows.length - 1)), x = g2(c);
  x.font = spec;
  x.fillStyle = "#fff";
  x.textBaseline = "middle";
  x.textAlign = "center";
  rows.forEach((r, i) => x.fillText(r, c.width / 2, EM + i * step));
  return shearRotate(warpBlock(crop({ w: c.width, h: c.height, layers: [c] }), warp), skew, rot, stretch);
}

//글자 모양 하나(쌓기 → 늘이기 → 기울이기 → 회전)를 기억해 둔다: 색이나 다른 상자만 바꿔 다시 그릴 때 안 바뀐 상자는 다시 만들지 않게
const shapes = new Map<string, Block>();
function shapeOf(st: St, lines: string[][], vertical: boolean, rot: number, withPer = true): Block {
  const per = withPer ? st.per ?? null : null;   // withPer = false: 글자별 서식을 뺀 덩어리 (크기·자리는 이것으로 정한다. 한 글자를 키워도 나머지는 그대로)
  const key = JSON.stringify([st.font, st.line ?? null, lines, vertical, st.small, st.skew, rot, st.stretch, st.warp, per]);
  const hit = shapes.get(key);
  if (hit) { shapes.delete(key); shapes.set(key, hit); return hit; }
  const b = st.line ? wordBlock(st.font, st.line, st.skew, rot, st.stretch, st.warp) : shearRotate(textBlock(st.font, lines, vertical, st.small, st.warp, per), st.skew, rot, st.stretch);
  if ([st.font, ...(per ?? []).flat().map((g) => g[0])].every((f) => !f || fontLoaded(f))) {
    shapes.set(key, b);
    if (shapes.size > 400) shapes.delete(shapes.keys().next().value!);
  }
  return b;
}

//원본 글자 직사각형(rect: 가운데 x, 가운데 y, 돌리기 전 폭, 높이) → 돌리기 전 자리 [x1, y1, x2, y2] (페이지 좌표). 그릴 때 이 자리를 기울기만큼 돌린다 (11-29)
const rectRegion = ([cx, cy, rw, rh]: number[]) => [cx - rw / 2, cy - rh / 2, cx + rw / 2, cy + rh / 2];

//색을 입힌 캔버스 (흰 글자 → color)
function tint(l: HTMLCanvasElement, color: string) {
  const c = canvas(l.width, l.height), x = g2(c);
  x.drawImage(l, 0, 0);
  x.globalCompositeOperation = "source-in";
  x.fillStyle = color;
  x.fillRect(0, 0, c.width, c.height);
  return c;
}

//글자 덩어리를 region 가운데에 그린다. region = 돌리기 전 자리 [x1, y1, x2, y2] (페이지 좌표), ang = 그 자리를 가운데를 축으로 돌린 각도(도, 시계 방향 +) (11-29).
//글자는 돌리지 않은 채로 자리에 맞춘 뒤 자리와 같이 돌려서 그린다. clip 이 있으면 그 밖은 안 그린다.
//→ 글자가 놓인 자리 [가운데 x, 가운데 y, 폭, 높이] (돌리기 전 크기), 폰트 px (Size px 와 같은 잣대), 테두리 두께, 세로쓰기(1/0)
function renderBox(ctx: CanvasRenderingContext2D, lines: string[][], st: St, region: number[], clip?: number[], ang = 0) {
  const [x1, y1, x2, y2] = region, rw = Math.max(8, x2 - x1), rh = Math.max(8, y2 - y1);
  const vertical = isVert(st, lines, rw, rh);
  const m0 = shapeOf(st, lines, vertical, 0);
  const ref = st.per ? shapeOf(st, lines, vertical, 0, false) : m0;
  const cell = (vertical ? ref.w : ref.h) / Math.max(1, lines.length);   // 글자 한 칸의 크기(px, 배율 1)
  let k: number;
  if (st.size) k = st.size / EM;   // Size px 를 정했으면 상자에 맞추지 않고 그 크기로 (넘쳐도 그대로)
  else {   // 상자에 맞추되, 글자 크기는 원본에서 잰 크기(cap)를 넘지 않는다. 가로쓰기는 늘이기만큼 세로가 길어서 나눠서 잰다
    k = Math.min(rw / ref.w, rh / ref.h);
    const e = cell / (vertical ? 1 : st.stretch);
    if (st.cap && e * k > st.cap) k = st.cap / e;
  }
  const m = resize(m0, Math.max(1, Math.floor(m0.w * k)), Math.max(1, Math.floor(m0.h * k)));
  const size = cell * k, edge = st.edge ?? Math.round(Math.min(4, Math.max(0.35, size * 0.055)) * 10) / 10;   // 테두리 = 사용자가 정한 두께, 없으면 글자 크기의 5.5% (0.35~4px)
  const cx = (x1 + x2) / 2, cy = (y1 + y2) / 2, px = -Math.floor(m.w / 2), py = -Math.floor(m.h / 2);
  const groups: Grp[] = st.per && st.groups ? st.groups : [[st.color, st.outline, null]];
  ctx.save();
  if (clip) { ctx.beginPath(); ctx.rect(clip[0], clip[1], clip[2], clip[3]); ctx.clip(); }
  ctx.translate(cx, cy);
  if (ang) ctx.rotate((ang * Math.PI) / 180);
  groups.forEach(([, o, e], g) => {   // 묶음마다 테두리를 먼저 다 칠하고 그 위에 글자를 칠한다
    const r = Math.round(e ?? edge);
    if (!o || (e ?? edge) <= 0) return;
    const t = tint(m.layers[g], o);
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (dx * dx + dy * dy <= r * r) ctx.drawImage(t, px + dx, py + dy);
  });
  groups.forEach(([c], g) => ctx.drawImage(tint(m.layers[g], c), px, py));
  ctx.restore();
  return [cx, cy, m.w, m.h, EM * k, edge, vertical ? 1 : 0];
}

//번역문을 줄로 나눈다: 띄어쓰기가 있으면 그대로 줄, 없으면 영역 비율에 맞게 k 글자씩 (한 줄에 최대 6)
function splitLines(text: string, region: number[], W: number, H: number): string[][] {
  const toks: string[] = [];
  for (const t0 of text.replace(/♥/g, "♡").split(/\s+/).filter(Boolean)) {
    const t = [...t0].filter((ch) => isHangul(ch) || SYMS.includes(ch)).join("");
    if (t && toks.length && ![...t].some(isHangul)) toks[toks.length - 1] += t;   // 따로 떨어진 ♡ 는 앞 줄 끝에 붙인다
    else if (t) toks.push(t);
  }
  if (!toks.length) { const plain = [...text].filter((ch) => !/\s/.test(ch)); return plain.length ? [plain] : []; }
  if (toks.length > 1) return toks.map((t) => [...t]);
  const chars = [...toks[0]], n = chars.length;
  const rw = Math.max(1, (region[2] - region[0]) * W), rh = Math.max(1, (region[3] - region[1]) * H);
  const [along, across] = rh > rw * 1.1 ? [rh, rw] : [rw, rh];
  let best = -1, bk = n;
  for (let k = 1; k <= Math.min(n, 6); k++) {
    const cell = Math.min(along / k, across / Math.ceil(n / k));
    if (cell > best) { best = cell; bk = k; }
  }
  const out: string[][] = [];
  for (let i = 0; i < n; i += bk) out.push(chars.slice(i, i + bk));
  return out;
}

//알파벳 효과음 줄바꿈 (12-03): size px 로 잰 폭이 width 를 넘으면 다음 줄. 한 단어가 width 보다 길면 글자 단위로 끊는다
function wrapWords(words: string[], width: number, size: number, family: string): string[] {
  const m = g2(canvas(1, 1));
  m.font = `${size}px "${family}", sans-serif`;
  const fits = (s: string) => m.measureText(s).width <= width;
  const out: string[] = [];
  let line = "";
  for (const w of words) {
    const cand = line ? `${line} ${w}` : w;
    if (fits(cand)) { line = cand; continue; }
    if (line) out.push(line);
    line = "";
    for (const ch of w) {
      if (!line || fits(line + ch)) line += ch;
      else { out.push(line); line = ch; }
    }
  }
  if (line) out.push(line);
  return out.length ? out : [words.join(" ")];
}

//글자 크기를 정한 자리 (12-03): 줄 길이(along, px) 에 그 크기(size, px)의 글자가 몇 개 들어가는지만 보고 채운 뒤 다음 줄로
function fillLines(chars: string[], along: number, size: number): string[][] {
  const per = Math.max(1, Math.floor(along / Math.max(1, size)));
  const out: string[][] = [];
  for (let i = 0; i < chars.length; i += per) out.push(chars.slice(i, i + per));
  return out;
}

//글자별 서식 (By letter) → per 와 색 묶음. 그릴 줄의 글자를 번역문의 글자 자리에 차례로 맞춘다 (줄 나누기가 빼는 띄어쓰기·기호는 건너뛴다). ch 가 그 자리 글자와 다르면 안 쓴다
function charPlan(c: Content, lines: string[][], color: string, outline: string | null): [Per | null, Grp[] | null] {
  const chars: Record<string, CharStyle> = c.chars ?? {};
  if (!Object.keys(chars).length) return [null, null];
  const text = c.translated ?? "", norm = text.replace(/♥/g, "♡");
  const groups: Grp[] = [[color, outline, null]], per: Per = [];
  let p = 0, used = false;
  for (const line of lines) {
    const row: Per[number] = [];
    for (const ch of line) {
      while (p < norm.length && norm[p] !== ch) p++;
      let ov: CharStyle | undefined = p < norm.length ? chars[String(p)] : undefined;
      if (ov && ov.ch !== text[p]) ov = undefined;
      p++;
      if (!ov) { row.push([null, 1, null, 0]); continue; }
      used = true;
      const col = ov.color_set || color, out = ov.stroke_set === null ? null : ov.stroke_set || outline, ew = ov.edge_set ?? null;
      let gi = groups.findIndex(([a, b, e]) => a === col && b === out && e === ew);
      if (gi < 0) { groups.push([col, out, ew]); gi = groups.length - 1; }
      row.push([ov.font ?? null, ov.scale ?? 1, ov.warp ? warpOf(ov.warp) ?? "off" : null, gi]);
    }
    per.push(row);
  }
  return used ? [per, groups] : [null, null];
}

//alphabet: 번역 언어가 알파벳·키릴 문자 (대문자 한 줄, 언제나 가로). skew: 그 언어 묶음의 폰트별 기울이기
type SfxOpts = { alphabet?: boolean; skew?: Record<string, number> };

//효과음을 지운 그림 위에 그린다 (look.keep 인 상자만. 폰트는 부르는 쪽이 상자마다 넣어 둔다: Project.withSfxFont). → 상자 id → 글자가 그려진 자리 (눌러서 고르고, TEXT 칸이 지금 폰트·크기를 보여 준다)
export function drawSfx(ctx: CanvasRenderingContext2D, contents: Content[], W: number, H: number, o: SfxOpts) {
  const frames = new Map<number, Frame>();
  type It = { c: Content; L: Look; box: number[]; region: number[]; lines: string[][]; font: string };
  const items: It[] = [];
  for (const c of contents) {
    if (c.hold) continue;   //Agent detect 로 채우고 아직 안 그린 상자 (PROCESS · Render 를 누르면 뗀다)
    const L = c.look;
    const art = c.sfx ? artOf(c) : undefined;
    if (art) {   //Codex 가 그린 그림 (12-02): 놓을 자리(손잡이로 바꿨으면 그 자리)에 늘려 그리고, 사용자가 돌렸으면 돌린다
      const [x1, y1, x2, y2] = c.box ?? c.art!.box, [dx, dy] = c.move ?? [0, 0];
      const w = x2 - x1, h = y2 - y1, cx = (x1 + x2) / 2 + dx, cy = (y1 + y2) / 2 + dy, ang = c.rotate_set ?? c.pos_rot ?? 0;   //돌린 탐지 상자는 편 그림을 받으니 그 각도로 (12-03)
      ctx.save();
      ctx.translate(cx, cy);
      if (ang) ctx.rotate((ang * Math.PI) / 180);
      ctx.drawImage(art, -w / 2, -h / 2, w, h);
      ctx.restore();
      frames.set(c.id, { cx, cy, x: -w / 2, y: -h / 2, w, h, angle: ang, box: [x1 + dx, y1 + dy, x2 + dx, y2 + dy] });
      continue;
    }
    if (!c.sfx || !(c.translated ?? "").trim() || !L?.keep) continue;
    const [px1, py1, px2, py2] = rotBounds(c).map(Math.trunc);   //돌린 탐지 상자는 감싸는 상자 (12-03)
    let [bx1, by1, bx2, by2] = (c.mask_area ?? c.pos).map(Math.trunc);
    bx1 = Math.max(0, Math.min(bx1, px1)); by1 = Math.max(0, Math.min(by1, py1)); bx2 = Math.min(W, Math.max(bx2, px2)); by2 = Math.min(H, Math.max(by2, py2));
    if (bx2 - bx1 < 8 || by2 - by1 < 8) continue;
    const cw = bx2 - bx1, ch = by2 - by1, region = [(px1 - bx1) / cw, (py1 - by1) / ch, (px2 - bx1) / cw, (py2 - by1) / ch];
    const lines = splitLines(c.translated!, region, cw, ch);
    if (lines.flat().length) items.push({ c, L, box: [bx1, by1, bx2, by2], region, lines, font: c.font ?? "Jua" });
  }
  const groups = new Map<number, It[]>();   // 이은 상자는 글씨체만 같게 (가장 크게 잰 상자 것)
  for (const it of items) if (it.c.group != null) groups.set(it.c.group, [...(groups.get(it.c.group) ?? []), it]);
  for (const g of groups.values()) { const lead = g.reduce((a, b) => ((b.L.area ?? 0) > (a.L.area ?? 0) ? b : a)); for (const it of g) it.font = lead.font; }
  for (const it of items) {
    const { c, L } = it, [dx, dy] = c.move ?? [0, 0];
    //글자색 = 원본에서 잰 색, 테두리 = 흰색(글자와 대비 3 미만이면 #111111). 사용자가 고른 색이 있으면 그 색 (stroke_set null = 테두리 없음)
    const color = c.color_set || L.color || "#000000";
    const auto = contrast(color, "#ffffff") >= 3 ? "#ffffff" : "#111111";   //두께는 edge_set (0 = 없음). 예전 저장분의 stroke_set null = 테두리 없음
    const outline = typeof c.stroke_set === "string" ? c.stroke_set : c.stroke_set === null && c.edge_set === undefined ? null : auto;
    const st: St = { font: it.font, skew: 0, small: SMALL, stretch: L.stretch ?? 1, color, outline, edge: c.edge_set, cap: L.cap ?? 0, size: c.size, warp: warpOf(c.warp), dir: c.dir };
    const [bx1, by1, bx2, by2] = it.box, bw = bx2 - bx1, bh = by2 - by1;
    let rect = L.rect ?? null, region = it.region, lines = it.lines, wide = false;
    if (o.alphabet) {   // 알파벳·키릴 문자: 대문자 한 줄로 가로로 쓴다. Direction 으로 세로쓰기면 단어마다 대문자를 위에서 아래로 쌓는다 (첫 단어가 오른쪽)
      const words = c.translated!.toUpperCase().split(/\s+/).map((w) => [...w].filter((ch) => hasChar(st.font, ch)).join("")).filter(Boolean);   //폰트에 없는 글자(♡ 등)는 뺀다
      const text = words.join(" ");
      if (!text) continue;
      const [rw, rh] = rect ? [rect[2], rect[3]] : [(region[2] - region[0]) * bw, (region[3] - region[1]) * bh];
      wide = rh > rw * 1.1 && text.length > 1;   // 세로로 긴 자리: 가로·세로를 바꿔(가운데는 그대로) 가로로 쓴다 (돌리지 않음)
      if (c.dir === "v") { lines = words.map((w) => [...w]); st.small = 1; }
      else if (wide && rect) rect = [rect[0], rect[1], rect[3], rect[2]];
      else if (wide) {
        const cx = ((region[0] + region[2]) / 2) * bw, cy = ((region[1] + region[3]) / 2) * bh;
        region = [(cx - rh / 2) / bw, (cy - rw / 2) / bh, (cx + rh / 2) / bw, (cy + rw / 2) / bh];
      }
      if (c.dir !== "v") {
        //손잡이로 자리를 정해 크기가 고정된 상자 (12-03): 그 크기로 자리 폭에 안 들어가면 줄을 바꾼다 (단어 단위, 한 단어가 넘치면 그 단어도 끊는다)
        const rows = c.box && st.size ? wrapWords(words, Math.max(8, c.box[2] - c.box[0]), st.size, st.font) : [text];
        if (rows.length > 1) wide = false;
        Object.assign(st, { line: rows.join("\n"), skew: o.skew?.[st.font] ?? 0 }); lines = [[...text]];
      }
    }
    //자리를 돌린 각도 (도, 시계 방향 +, 11-29): 사용자가 돌렸으면 그 각도, 아니면 원본에서 잰 기울기 (tilt 는 반시계 +). 가로로 바꿔 쓰는 알파벳은 0
    const ang = c.rotate_set ?? c.pos_rot ?? (wide ? 0 : -(L.tilt ?? 0));   //돌린 탐지 상자는 그 각도 (12-03)
    let q: number[] | null = null, at: number[] | undefined, reg: number[] = [];   //reg = 글자를 맞춰 넣은 자리 (화면의 파란 테두리, 11-29)
    const spot = c.box ?? (c.pos_rot ? c.pos : undefined);   //돌린 탐지 상자(12-03)는 돌리기 전 상자 모양으로 줄을 나눠 그 각도로 그린다
    if (spot) {   // 사용자가 손잡이로 정한 글자 자리: 그 자리 모양으로 줄을 다시 나누고 그 안에 맞춰 그린다 (자리 밖으로도 나갈 수 있다)
      const [x1, y1, x2, y2] = spot;
      if (!st.line && !o.alphabet) {
        const bw = Math.max(8, x2 - x1), bh = Math.max(8, y2 - y1);
        //크기를 정했으면 (12-03, 손잡이로 자리를 바꾸면 그때 크기로 고정된다): 그 크기로 한 줄에 들어가는 만큼 쓰고, 안 들어가면 바로 다음 줄
        const fixed = st.size ? fillLines(splitLines(c.translated!, [0, 0, 1, 1], 1, 1).flat(), c.dir === "v" || (!c.dir && bh > bw * 1.1) ? bh : bw, st.size) : null;
        const l = fixed ?? splitLines(c.translated!, [0, 0, 1, 1], bw, bh);
        if (l.length) lines = l;
      }
      q = [x1 + dx, y1 + dy, x2 + dx, y2 + dy];
    }
    if (!st.line) [st.per, st.groups] = charPlan(c, lines, color, outline);
    if (!spot) {
      const r = rect ? rectRegion(rect).map((v, i) => (i % 2 ? (v - by1) / bh : (v - bx1) / bw)) : region;
      reg = [bx1 + r[0] * bw, by1 + r[1] * bh, bx1 + r[2] * bw, by1 + r[3] * bh];
      if (st.size || dx || dy || wide) {   // 크기를 정했거나 옮긴 글자, 가로로 넘치는 알파벳은 상자 밖으로 나갈 수 있다 (자리는 같은 가운데 + move)
        q = [bx1 + r[0] * bw + dx, by1 + r[1] * bh + dy, bx1 + r[2] * bw + dx, by1 + r[3] * bh + dy];
        if (wide) {   // 페이지 밖으로는 안 나가게
          const shift = q[0] < 0 ? -q[0] : q[2] > W ? W - q[2] : 0;
          [q[0], q[2]] = q[2] - q[0] >= W ? [0, W] : [q[0] + shift, q[2] + shift];
        }
      } else at = renderBox(ctx, lines, st, reg, [bx1, by1, bw, bh], ang);   // 나머지는 상자 안에만
    }
    if (q) at = renderBox(ctx, lines, st, q, undefined, ang);
    const [cx, cy, w, h, fp, ew, v] = at!;
    frames.set(c.id, { cx, cy, x: -w / 2, y: -h / 2, w, h, angle: ang, size: fp, font: st.font, edge: st.outline ? ew : 0, v: !!v, box: q ?? reg });
  }
  return frames;
}
