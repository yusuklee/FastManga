import { useEffect, useRef, useState } from "react";
import { Project, type Content } from "./Project";
import { API } from "./api";

//시작 화면: 위쪽 우주 띠(앱 이름) + 새 프로젝트 카드 / 프로젝트 카드 격자

//백엔드 /projects 응답
type ProjectSummary = { name: string; pages: number; done: number; updated?: number; thumb?: string | null };
export type ProjectDetail = {
  name: string;
  pages: { file: string; name: string; url: string }[];
  contents: Record<string, Content[]>;
  erased: Record<string, string>;
  censor?: Record<string, string>; //검열 붓으로 가린 자리 PNG (12-03)
  gpt?: Record<string, string>; //Send GPT 로 받은 번역된 쪽 그림 (12-04)
};

//데스크톱 앱(pywebview)이면 window.pywebview.api 가 있다. 폴더 선택창을 앱이 직접 띄운다
declare global {
  interface Window {
    pywebview?: { api: { pick_folder(): Promise<{ path: string } | null>; fullscreen(): Promise<void> } };
  }
}
const isDesktop = () => !!window.pywebview?.api;

const okJson = async (r: Response) => {
  if (!r.ok) throw new Error(`${r.status} ${(await r.text()).slice(0, 300)}`);
  return r.json();
};

function App() {
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [name, setName] = useState("");
  const [current, setCurrent] = useState<ProjectDetail | null>(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  const refresh = () =>
    fetch(`${API}/projects`).then(okJson).then(setProjects).catch(() => setProjects([]));
  const [backendUp, setBackendUp] = useState(false);
  useEffect(() => {
    let timer = 0;
    const check = async () => {
      try {
        setProjects(await fetch(`${API}/projects`).then(okJson));
        setBackendUp(true);
      } catch {
        setBackendUp(false);
        timer = window.setTimeout(check, 1500);
      }
    };
    check();
    return () => window.clearTimeout(timer);
  }, []);

  //화면 모드(화이트·블랙, 12-02): 저장된 설정을 읽어 프로젝트 목록 화면부터 적용한다. 프로젝트 안에서는 Project.tsx 가 설정이 바뀔 때마다 맞춘다
  useEffect(() => {
    if (!backendUp) return;
    fetch(`${API}/settings`).then(okJson).then((s: { theme?: string }) => document.documentElement.classList.toggle("dark", s.theme !== "light")).catch(() => {});
  }, [backendUp]);

  //자동 업데이트: 백엔드가 GitHub 최신 릴리스를 확인해 새 버전이면 띠를 띄운다. Update 를 누르면 받아서 설치하고 앱을 다시 켠다
  type UpdateInfo = { available?: boolean; current: string; latest: string | null; page: string; installed: boolean; state: string; text: string; pct: number | null };
  const [update, setUpdate] = useState<UpdateInfo | null>(null);
  useEffect(() => {
    if (!backendUp) return;
    fetch(`${API}/update/check`).then(okJson).then((u: UpdateInfo) => { if (u.available) setUpdate(u); }).catch(() => {});
  }, [backendUp]);
  const runUpdate = async () => {
    if (!update) return;
    if (!update.installed) { window.open(update.page, "_blank"); return; }
    let s: UpdateInfo = await fetch(`${API}/update/install`, { method: "POST" }).then(okJson);
    while (s.state === "downloading" || s.state === "installing") {
      setUpdate({ ...update, ...s });
      await new Promise((r) => setTimeout(r, 500));
      s = await fetch(`${API}/update/status`).then(okJson).catch(() => ({ ...s, state: "installing", text: "Restarting..." }));
    }
    setUpdate({ ...update, ...s });
  };

  const fail = (e: unknown) => {
    if (e instanceof TypeError) { //fetch 자체가 실패 = 백엔드가 꺼져 있거나 다시 켜지는 중
      setBackendUp(false);
      setError("Backend is not responding (starting or restarting). Wait a moment and try again.");
      return;
    }
    setError(e instanceof Error ? e.message : String(e));
  };

  const chooseFolder = async () => {
    if (!isDesktop()) return fileRef.current?.click();
    const picked = await window.pywebview!.api.pick_folder();
    if (!picked) return;
    setBusy("Creating project...");
    try {
      const d: ProjectDetail = await fetch(`${API}/projects/from_folder`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name.trim(), folder: picked.path }),
      }).then(okJson);
      setName("");
      await refresh();
      setCurrent(d);
    } catch (e) {
      fail(e);
    } finally {
      setBusy("");
    }
  };

  const handleFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = "";
    if (!files.length) return;
    const form = new FormData();
    form.append("name", name.trim());
    for (const f of files) form.append("files", f, f.webkitRelativePath || f.name);
    setBusy(`Copying ${files.length} pages...`);
    try {
      const d: ProjectDetail = await fetch(`${API}/projects/upload`, { method: "POST", body: form }).then(okJson);
      setName("");
      await refresh();
      setCurrent(d);
    } catch (err) {
      fail(err);
    } finally {
      setBusy("");
    }
  };

  const open = async (p: ProjectSummary) => {
    try {
      setCurrent(await fetch(`${API}/projects/${encodeURIComponent(p.name)}`).then(okJson));
    } catch (e) {
      fail(e);
    }
  };

  const remove = async (p: ProjectSummary) => {
    if (!window.confirm(`Delete project "${p.name}"? This removes its copied pages and results. This cannot be undone.`)) return;
    try {
      await fetch(`${API}/projects/${encodeURIComponent(p.name)}`, { method: "DELETE" }).then(okJson);
      await refresh();
    } catch (e) {
      fail(e);
    }
  };

  if (current)
    return (
      <Project
        project={current}
        onBack={() => {
          setCurrent(null);
          refresh();
        }}
      />
    );

  return (
    <div className="min-h-screen bg-muted/60">
      {update && (
        <div className="flex items-center justify-center gap-3 bg-primary px-4 py-2 text-sm text-primary-foreground">
          {update.state === "downloading" || update.state === "installing"
            ? <span>{update.text}{update.pct !== null && update.pct !== undefined ? ` ${update.pct}%` : ""}</span>
            : update.state === "error"
              ? <span>Update failed: {update.text}</span>
              : <span>FastManga v{update.latest} is available (you have v{update.current}).</span>}
          {(update.state === "idle" || update.state === "error") && (
            <button type="button" onClick={runUpdate} className="rounded-md bg-white/20 px-3 py-1 text-xs font-medium hover:bg-white/30">
              {update.installed ? "Update now" : "Open download page"}
            </button>
          )}
          {(update.state === "idle" || update.state === "error") && (
            <button type="button" onClick={() => setUpdate(null)} className="text-xs text-white/70 hover:text-white">Later</button>
          )}
        </div>
      )}
      {/* 위쪽 띠: 우주 사진(public/space.png) 위에 어두운 그라데이션을 깔아 글자가 읽히게 */}
      <header className="relative overflow-hidden px-8 pb-16 pt-12 text-white">
        <div className="absolute inset-0 bg-[url('/space.png')] bg-cover bg-center" aria-hidden />
        <div className="absolute inset-0 bg-[linear-gradient(to_bottom,rgba(10,16,51,0.35),rgba(10,16,51,0.75))]" aria-hidden />
        <div className="relative mx-auto max-w-5xl">
          <p className="text-[11px] font-semibold tracking-[0.25em] text-white/60">FASTMANGA</p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight">Projects</h1>
          <p className="mt-1 text-sm text-white/70">Pick a folder of manga pages. Detect, translate, erase, render, export.</p>
        </div>
      </header>

      <main className="relative z-10 mx-auto -mt-8 grid max-w-5xl gap-6 px-8 pb-12 md:grid-cols-[18rem_1fr]">
        {/* 새 프로젝트 */}
        <section className="rounded-2xl border bg-background p-5 shadow-[0_8px_30px_rgba(10,16,51,0.10)]">
          <h2 className="text-sm font-semibold">New project</h2>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Project name (optional)"
            className="mt-3 h-9 w-full rounded-lg border bg-background px-3 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/20"
          />
          <button
            type="button"
            disabled={!!busy || !backendUp}
            onClick={chooseFolder}
            className="mt-3 flex w-full flex-col items-center gap-1 rounded-xl border-2 border-dashed border-primary/40 bg-accent/40 px-4 py-6 text-sm transition-colors hover:border-primary hover:bg-accent disabled:opacity-60"
          >
            <span className="text-2xl">📂</span>
            <span className="font-medium text-accent-foreground">{busy || (backendUp ? "Choose a folder" : "Starting backend...")}</span>
            <span className="text-[11px] text-muted-foreground">Images inside become pages</span>
          </button>
          <input ref={fileRef} type="file" multiple {...{ webkitdirectory: "" }} className="hidden" onChange={handleFiles} />
          {error && (
            <p className="mt-3 rounded-lg bg-destructive/10 px-3 py-2 text-xs text-destructive" onClick={() => setError("")}>
              {error}
            </p>
          )}
        </section>

        {/* 프로젝트 카드 격자 */}
        <section className="rounded-2xl border bg-background p-5 shadow-[0_8px_30px_rgba(10,16,51,0.10)]">
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-semibold">Your projects</h2>
            <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] text-muted-foreground">{projects.length}</span>
          </div>

          {projects.length === 0 ? (
            <div className="flex flex-col items-center gap-1 py-14 text-center">
              <span className="text-3xl">🗂</span>
              <p className="text-sm font-medium text-muted-foreground">No projects yet</p>
              <p className="text-[11px] text-muted-foreground/70">Choose a folder on the left to start</p>
            </div>
          ) : (
            <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {projects.map((p) => (
                <li key={p.name} className="group relative">
                  <button
                    onClick={() => open(p)}
                    className="flex w-full items-center gap-3 rounded-xl border p-3 text-left transition-all hover:-translate-y-0.5 hover:border-primary/50 hover:shadow-md"
                  >
                    {p.thumb ? (
                      <img src={`${API}${p.thumb}`} alt="" className="h-12 w-9 shrink-0 rounded object-cover ring-1 ring-black/10" />
                    ) : (
                      <span className="flex h-12 w-9 shrink-0 items-center justify-center rounded-lg bg-accent text-lg text-accent-foreground">📁</span>
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{p.name}</span>
                      <span className="block text-[11px] text-muted-foreground">
                        {p.pages} pages{p.done ? ` · ${p.done} erased` : ""}
                      </span>
                    </span>
                  </button>
                  <button
                    onClick={() => remove(p)}
                    title="Delete project"
                    className="absolute right-2 top-2 hidden rounded px-1.5 text-xs text-muted-foreground hover:bg-destructive/10 hover:text-destructive group-hover:block"
                  >
                    ✕
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </main>
    </div>
  );
}

export default App;
