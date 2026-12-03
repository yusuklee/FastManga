import { useState, type InputHTMLAttributes } from "react";

//숫자 칸 (12-03, Size px · 테두리 두께): 치는 동안에는 친 글자를 그대로 둔다 (지워서 비워도 지금 값으로 다시 안 채운다).
//min 이상 숫자가 되면 바로 적용하고, 칸을 벗어날 때(또는 Enter) 비어 있으면 undefined(자동)
export function NumInput({ value, min, onValue, ...rest }: Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "min" | "type"> & {
  value: number | string;
  min: number;
  onValue: (v: number | undefined) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);   //null = 치는 중이 아님 → value 를 보여 준다
  return (
    <input
      type="number"
      min={min}
      {...rest}
      value={draft ?? value}
      onFocus={(e) => { setDraft(String(value)); rest.onFocus?.(e); }}
      onChange={(e) => {
        setDraft(e.target.value);
        if (e.target.value !== "" && Number(e.target.value) >= min) onValue(Number(e.target.value));
      }}
      onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); rest.onKeyDown?.(e); }}
      onBlur={(e) => { if (draft === "") onValue(undefined); setDraft(null); rest.onBlur?.(e); }}
    />
  );
}
