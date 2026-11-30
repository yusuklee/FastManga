//단축키 (11-30): 동작 목록과 기본 키. 사용자가 설정 창 Shortcuts 탭에서 바꾼 키는 settings.keys 에 { 동작 id: 키 } 로 저장된다
export const SHORTCUTS: { id: string; group: string; label: string; key: string }[] = [
  { id: "prevPage", group: "Pages", label: "Previous page", key: "ArrowLeft" },
  { id: "nextPage", group: "Pages", label: "Next page", key: "ArrowRight" },
  { id: "scrollUp", group: "Pages", label: "Scroll up", key: "ArrowUp" },
  { id: "scrollDown", group: "Pages", label: "Scroll down", key: "ArrowDown" },
  { id: "fullscreen", group: "View", label: "Fullscreen", key: "F" },
  { id: "viewOriginal", group: "View", label: "Show Original", key: "1" },
  { id: "viewErased", group: "View", label: "Show Erased", key: "2" },
  { id: "viewTranslated", group: "View", label: "Show Translated", key: "3" },
  { id: "selectAll", group: "Text", label: "Select all text", key: "Ctrl+A" },
  { id: "direction", group: "Text", label: "Direction", key: "D" },
  { id: "unmove", group: "Text", label: "Unmove", key: "U" },
  { id: "process", group: "Run", label: "PROCESS", key: "P" },
  { id: "export", group: "Run", label: "EXPORT", key: "E" },
  { id: "help", group: "Help", label: "Shortcut help", key: "F1" },
];

//누른 키 → "Ctrl+Shift+A" 같은 이름. Ctrl·Shift·Alt 만 누른 것은 null
//글자·숫자 키는 자판 자리(e.code)로 읽는다: 한글 입력 상태에서도 같은 키로 잡힌다
export function comboOf(e: KeyboardEvent): string | null {
  if (["Control", "Shift", "Alt", "Meta"].includes(e.key)) return null;
  const key = e.code.startsWith("Key") ? e.code.slice(3) : e.code.startsWith("Digit") ? e.code.slice(5) : e.key === " " ? "Space" : e.key.length === 1 ? e.key.toUpperCase() : e.key;
  return [e.ctrlKey || e.metaKey ? "Ctrl" : "", e.altKey ? "Alt" : "", e.shiftKey ? "Shift" : "", key].filter(Boolean).join("+");
}

//동작의 지금 키 (사용자가 바꾼 키, 없으면 기본 키)
export const keyOf = (keys: Record<string, string> | undefined, id: string) => keys?.[id] ?? SHORTCUTS.find((s) => s.id === id)!.key;

//누른 키에 걸린 동작 id
export const actionOf = (keys: Record<string, string> | undefined, combo: string) => SHORTCUTS.find((s) => keyOf(keys, s.id) === combo)?.id;

const ARROWS: Record<string, string> = { ArrowLeft: "←", ArrowRight: "→", ArrowUp: "↑", ArrowDown: "↓" };
//화면에 보여 줄 키 이름
export const showKey = (combo: string) => combo.split("+").map((k) => ARROWS[k] ?? k).join(" + ");
