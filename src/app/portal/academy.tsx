"use client";
import { askCrm } from "@/components/ui/ask-crm";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import { connectPlayer } from "@/lib/academy-player";
import {
  Maximize,
  Minimize,
  Volume2,
  Monitor,
  Play,
  Pause,
  ArrowLeft,
  ArrowRight,
  Award,
  BookOpen,
  CheckCircle2,
  CirclePlay,
  FileText,
  GraduationCap,
  Grid2X2,
  LockKeyhole,
  Printer,
} from "lucide-react";
import type {
  StudentData,
  StudentAction,
  Lesson,
  Certificate,
} from "@/lib/academy";
import { academyVideo } from "@/lib/academy-video";
import { nextSteps } from "@/lib/academy-plan";
import { StudyGoal } from "./study-goal";
import { LessonTutor } from "./lesson-tutor";
import { CommerceShop, CommerceBrand } from "./commerce-school";
import { ExamPanel, LearningPaths, AwardCode } from "./academy-exams";
import { CertificatePaper } from "@/components/academy/certificate";
import "./academy.css";

type Course = StudentData["courses"][number];
const endpoint = "/portal/api/cursos";
async function go(
  course?: Course,
  lesson?: Lesson,
  tab = "meus",
  award?: Certificate,
) {
  if (
    document.querySelector(".ac-split[data-note-dirty=true]") &&
    !(await askCrm({
      title: "Descartar anotações?",
      message: "Sair da aula e descartar as anotações não salvas?",
      confirmLabel: "Descartar e sair",
      tone: "warning",
    }))
  )
    return;
  const params = new URLSearchParams({ guia: "cursos", vista: tab });
  if (course) params.set("curso", course.id);
  if (lesson) params.set("aula", lesson.id);
  if (award) params.set("certificado", award.id);
  window.history.pushState(null, "", "/portal?" + params);
  document
    .querySelector<HTMLElement>(".academy")
    ?.focus({ preventScroll: true });
  window.scrollTo(0, 0);
}
function tabs(
  labels: string[],
  icons: ReactNode[],
  active: number,
  click: (i: number) => void,
) {
  return (
    <div className="ac-tabs">
      {labels.map((t, i) => (
        <button key={t} aria-pressed={active === i} onClick={() => click(i)}>
          {icons[i]}
          {t}
        </button>
      ))}
    </div>
  );
}
function Art({ course }: { course: Course }) {
  const [failed, setFailed] = useState(false);
  return (
    <div
      className="ac-art"
      style={
        { "--tone": (course.title.length * 73) % 360 } as React.CSSProperties
      }
    >
      {course.cover && !failed ? (
        <img
          alt=""
          src={course.cover}
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
        />
      ) : (
        <GraduationCap size={76} />
      )}
      <span>{course.minutes} min</span>
    </div>
  );
}
function AwardSheet({ award, brand }: { award: Certificate; brand: string }) {
  return (
    <>
      <div className="ac-row">
        <button onClick={() => go(undefined, undefined, "certificados")}>
          <ArrowLeft /> Certificados
        </button>
        <button className="portal-button" onClick={() => window.print()}>
          <Printer />
          Imprimir ou salvar PDF
        </button>
      </div>
      <div className="ac-sheet">
        <CertificatePaper
          award={award}
          brand={brand}
          code={<AwardCode award={award} />}
        />
      </div>
    </>
  );
}
async function load(
  action?: StudentAction,
  signal?: AbortSignal,
): Promise<StudentData> {
  const response = await fetch(endpoint, {
    signal,
    cache: "no-store",
    ...(action
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(action),
        }
      : {}),
  });
  const data = await response.json();
  if (!response.ok)
    throw new Error(data.error?.message || "Não foi possível acessar o curso.");
  return data;
}
function clock(seconds: number) {
  return (
    Math.floor(seconds / 60) +
    ":" +
    String(Math.floor(seconds % 60)).padStart(2, "0")
  );
}
function Movie({
  courseId,
  onNext,
  lesson,
  start,
  persist,
}: {
  lesson: Lesson;
  onNext?: () => void;
  start: number;
  courseId: string;
  persist: (seconds: number, force: boolean) => void;
}) {
  const source = academyVideo(lesson.url);
  const native = useRef<HTMLVideoElement>(null),
    box = useRef<HTMLDivElement>(null),
    adapter = useRef<ReturnType<typeof connectPlayer> | null>(null);
  const [theater, setTheater] = useState(false),
    [nativeFull, setNativeFull] = useState(false),
    [fallback, setFallback] = useState(false),
    [failure, setFailure] = useState(false);
  const [state, setState] = useState({
    playing: false,
    seconds: 0,
    volume: 1,
    duration: 0,
  });
  useEffect(() => {
    const jump = (e: Event) => {
      const d = (e as CustomEvent).detail;
      if (d?.id !== lesson.id || !Number.isFinite(d.seconds)) return;
      if (native.current) native.current.currentTime = d.seconds;
      else adapter.current?.seek(d.seconds);
    };
    window.addEventListener("academy-seek", jump);
    return () => window.removeEventListener("academy-seek", jump);
  }, [lesson.id]);
  const playhead = useRef(0);
  playhead.current = state.seconds;
  useEffect(() => {
    if (!state.playing) return;
    let prev = playhead.current,
      last = performance.now();
    const report = () => {
      const now = performance.now(),
        elapsed = (now - last) / 1000,
        delta = playhead.current - prev;
      last = now;
      prev = playhead.current;
      if (delta <= 0 || delta > elapsed * 3 || elapsed < 1 || elapsed > 35)
        return;
      void fetch("/portal/api/activity", {
        method: "POST",
        keepalive: true,
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          courseId,
          lessonId: lesson.id,
          seconds: Math.round(elapsed),
        }),
      }).catch(() => {});
    };
    const timer = setInterval(report, 20000);
    return () => {
      clearInterval(timer);
      report();
    };
  }, [state.playing, courseId, lesson.id]);
  const [rate, setRate] = useState(1);
  const preference = "academy-next-" + courseId;
  const [auto, setAuto] = useState(() => {
    try {
      return sessionStorage.getItem(preference) === "on";
    } catch {
      return false;
    }
  });
  const [ended, setEnded] = useState(false);
  const [countdown, remaining] = useState(0);
  const nextRef = useRef(onNext);
  useEffect(() => {
    nextRef.current = onNext;
  }, [onNext]);
  useEffect(() => {
    if (ended && auto && nextRef.current) remaining(5);
    else remaining(0);
  }, [ended, auto]);
  useEffect(() => {
    if (!countdown || !auto || !ended) return;
    const timer = setTimeout(() => {
      remaining(countdown - 1);
      if (
        countdown === 1 &&
        !document.querySelector(".ac-split[data-note-dirty=true]")
      )
        nextRef.current?.();
    }, 1000);
    return () => clearTimeout(timer);
  }, [countdown, auto, ended]);
  const full = nativeFull || fallback;
  useEffect(() => {
    const change = () =>
      setNativeFull(
        !!box.current && document.fullscreenElement === box.current,
      );
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (fallback) setFallback(false);
        else if (!document.fullscreenElement) setTheater(false);
      }
    };
    document.addEventListener("fullscreenchange", change);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("fullscreenchange", change);
      document.removeEventListener("keydown", escape);
    };
  }, [fallback]);
  useEffect(() => () => adapter.current?.destroy(), []);
  async function fullscreen() {
    if (nativeFull) {
      await document.exitFullscreen();
      return;
    }
    if (fallback) {
      setFallback(false);
      return;
    }
    try {
      await box.current!.requestFullscreen();
    } catch {
      setFallback(true);
    }
  }
  function refresh() {
    const v = native.current;
    if (!v) return;
    if (!v.paused) setEnded(false);
    setState({
      playing: !v.paused,
      seconds: v.currentTime,
      volume: v.muted ? 0 : v.volume,
      duration: Number.isFinite(v.duration) ? v.duration : 0,
    });
    persist(v.currentTime, v.paused);
  }
  if (!source || failure)
    return (
      <div className="ac-box">
        Vídeo indisponível. Verifique o link com a equipe.
      </div>
    );
  return (
    <div
      ref={box}
      className={
        "ac-player" +
        (theater ? " ac-theater" : "") +
        (fallback ? " ac-full" : "")
      }
    >
      {source.kind === "video" ? (
        <video
          className="ac-video"
          ref={native}
          aria-label={lesson.title}
          controls
          onEnded={() => setEnded(true)}
          onRateChange={(e) => setRate(e.currentTarget.playbackRate)}
          playsInline
          preload="metadata"
          src={source.src}
          onLoadedMetadata={(e) => {
            if (start && start < e.currentTarget.duration - 1)
              e.currentTarget.currentTime = start;
            refresh();
          }}
          onTimeUpdate={refresh}
          onPause={refresh}
          onPlay={refresh}
          onVolumeChange={refresh}
          onError={() => setFailure(true)}
        />
      ) : (
        <iframe
          className="ac-video"
          src={source.src}
          title={lesson.title}
          referrerPolicy="strict-origin-when-cross-origin"
          allow="fullscreen; picture-in-picture; encrypted-media"
          allowFullScreen
          onLoad={(e) => {
            adapter.current?.destroy();
            let resumed = false;
            adapter.current = connectPlayer(
              e.currentTarget,
              source.provider,
              (s) => {
                if (s.ended) setEnded(true);
                else if (s.playing) setEnded(false);
                setState((prev) => ({ ...prev, ...s }));
                if (!resumed && s.duration) {
                  resumed = true;
                  if (start && start < s.duration - 1) {
                    adapter.current?.seek(start);
                    return;
                  }
                }
                if (s.seconds !== undefined && resumed)
                  persist(s.seconds, s.playing === false);
              },
            );
          }}
        />
      )}
      <div className="ac-bar">
        {state.duration > 0 && (
          <>
            <input
              aria-label="Posição no vídeo"
              type="range"
              min={0}
              max={state.duration}
              step={0.1}
              value={state.seconds}
              onChange={(e) => {
                const val = e.target.valueAsNumber;
                if (native.current) native.current.currentTime = val;
                else adapter.current?.seek(val);
                setState({ ...state, seconds: val });
              }}
            />
            <button
              aria-label={state.playing ? "Pausar" : "Reproduzir"}
              onClick={() => {
                const v = native.current;
                if (v) {
                  if (v.paused) void v.play().catch(() => {});
                  else v.pause();
                } else if (state.playing) adapter.current?.pause();
                else adapter.current?.play();
              }}
            >
              {state.playing ? <Pause /> : <Play />}
            </button>
            <span>
              {clock(state.seconds)} / {clock(state.duration)}
            </span>
            {source.kind === "video" && (
              <select
                aria-label="Velocidade de reprodução"
                value={rate}
                onChange={(e) => {
                  if (native.current)
                    native.current.playbackRate = Number(e.target.value);
                }}
              >
                {[0.5, 0.75, 1, 1.25, 1.5, 1.75, 2].map((speed) => (
                  <option key={speed} value={speed}>
                    {speed.toLocaleString("pt-BR")}×
                  </option>
                ))}
              </select>
            )}
            <Volume2 size={16} />
            <input
              aria-label="Volume"
              type="range"
              min="0"
              max="1"
              step="0.01"
              value={state.volume}
              onChange={(e) => {
                const val = e.target.valueAsNumber;
                if (native.current) {
                  native.current.muted = false;
                  native.current.volume = val;
                } else adapter.current?.volume(val);
                setState({ ...state, volume: val });
              }}
            />
          </>
        )}
        {!full && (
          <button
            className="ac-mode"
            aria-label={theater ? "Modo normal" : "Modo teatro"}
            aria-pressed={theater}
            onClick={() => {
              setTheater(!theater);
              requestAnimationFrame(() =>
                box.current?.scrollIntoView({ block: "center" }),
              );
            }}
            title={theater ? "Modo normal" : "Modo teatro"}
          >
            <Monitor />
            <span>{theater ? "Modo normal" : "Modo teatro"}</span>
          </button>
        )}
        <button
          className={full ? "ac-mode" : ""}
          title={full ? "Sair da tela cheia" : "Tela cheia"}
          aria-label={full ? "Sair da tela cheia" : "Tela cheia"}
          onClick={fullscreen}
        >
          {full ? <Minimize /> : <Maximize />}
        </button>
        {onNext && (
          <div className="ac-advance">
            <label>
              <input
                type="checkbox"
                checked={auto}
                onChange={(e) => {
                  const checked = e.target.checked;
                  setAuto(checked);
                  try {
                    sessionStorage.setItem(preference, checked ? "on" : "off");
                  } catch {}
                }}
              />{" "}
              Avançar ao terminar
            </label>
            {countdown > 0 ? (
              <button type="button" onClick={() => setEnded(false)}>
                Cancelar avanço ({countdown}s)
              </button>
            ) : (
              <small>Conclusão manual</small>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function Player({
  course,
  lesson,
  data,
  update,
  outline,
}: {
  course: Course;
  lesson: Lesson;
  data: StudentData;
  update: React.Dispatch<React.SetStateAction<StudentData | undefined>>;
  outline: ReactNode;
}) {
  const row = data.progress.find(
    (p) => p.courseId === course.id && p.lessonId === lesson.id,
  );
  const idx = course.lessons.indexOf(lesson);
  const award = data.certificates.find((c) => c.courseId === course.id);
  const [section, setSection] = useState(0),
    [note, setNote] = useState(row?.note ?? ""),
    [busy, setBusy] = useState(false),
    [status, setStatus] = useState("");

  const dirty = note !== (row?.note ?? "");
  useEffect(() => {
    if (!dirty) return;
    function warn(e: BeforeUnloadEvent) {
      e.preventDefault();
      e.returnValue = true;
    }
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  const last = useRef(row?.seconds ?? 0);
  const action = {
    action: "progress",
    courseId: course.id,
    lessonId: lesson.id,
  } as const;
  async function save(patch: { done: true } | { note: string }) {
    setBusy(true);
    setStatus("");
    try {
      const result = await load({ ...action, ...patch });
      update(result);
      setStatus("note" in patch ? "Anotações salvas." : "Aula concluída.");
    } catch {
      setStatus("Não foi possível salvar. Confira o acesso e tente novamente.");
    } finally {
      setBusy(false);
    }
  }
  function position(value: number, force = false) {
    const seconds = Math.floor(value);
    if (
      !Number.isFinite(seconds) ||
      seconds === last.current ||
      (!force && Math.abs(seconds - last.current) < 20)
    )
      return;
    last.current = seconds;
    void load({ ...action, seconds })
      .then((saved) => {
        const fresh = saved.progress.find(
          (p) => p.lessonId === lesson.id && p.courseId === course.id,
        );
        if (!fresh || seconds !== last.current) return;
        // Only merge position so a delayed checkpoint never replaces newer notes or certificates.
        update((current) => {
          if (!current) return current;
          const previous = current.progress.find(
            (p) => p.lessonId === lesson.id && p.courseId === course.id,
          );
          if (previous && previous.updatedAt > fresh.updatedAt) return current;
          return {
            ...current,
            progress: [
              previous
                ? { ...previous, seconds, updatedAt: fresh.updatedAt }
                : fresh,
              ...current.progress.filter((p) => p !== previous),
            ],
          };
        });
      })
      .catch(() => setStatus("Não foi possível salvar a posição do vídeo."));
  }
  return (
    <>
      <div className="ac-row">
        <button onClick={() => go(course)}>
          <ArrowLeft />
          {course.title}
        </button>
        <span className="ac-pill">
          Aula {idx + 1} de {course.lessonCount}
        </span>
      </div>
      <div className="ac-split" data-note-dirty={dirty}>
        <div className="ac-stack">
          <Movie
            onNext={
              course.lessons[idx + 1]
                ? () => go(course, course.lessons[idx + 1])
                : undefined
            }
            courseId={course.id}
            lesson={lesson}
            start={row?.seconds ?? 0}
            persist={position}
          />
          <div className="ac-row">
            <h1>{lesson.title}</h1>
            {row?.done ? (
              <span className="ac-pill">
                <CheckCircle2 />
                Concluída
              </span>
            ) : (
              <button
                disabled={busy}
                className="portal-button"
                onClick={() => save({ done: true })}
              >
                <CheckCircle2 />
                Concluir aula
              </button>
            )}
          </div>
          <div role="status">{status}</div>
          {award && (
            <button
              className="ac-box"
              onClick={() => go(undefined, undefined, "certificados", award)}
            >
              <Award />
              Ver certificado
            </button>
          )}
          <section className="ac-box">
            {tabs(
              ["Sobre a aula", "Materiais", "Anotações"],
              [],
              section,
              setSection,
            )}
            {section === 0 ? (
              <p>{lesson.description || course.description || lesson.title}</p>
            ) : section === 1 ? (
              lesson.materials.length ? (
                lesson.materials.map((item, i) => (
                  <a
                    key={i}
                    href={item.url}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <FileText />
                    {item.title}
                  </a>
                ))
              ) : (
                <p>Nenhum material adicional.</p>
              )
            ) : (
              <>
                <textarea
                  aria-label="Anotações pessoais"
                  rows={5}
                  maxLength={10000}
                  value={note}
                  onChange={(e) => {
                    setNote(e.target.value);
                    setStatus("");
                  }}
                />
                <button
                  className="portal-button"
                  disabled={busy || note === (row?.note ?? "")}
                  onClick={() => save({ note })}
                >
                  Salvar anotações
                </button>
              </>
            )}
          </section>
          <div className="ac-row">
            <button
              disabled={!idx}
              onClick={() => go(course, course.lessons[idx - 1])}
            >
              <ArrowLeft />
              Anterior
            </button>
            <button
              disabled={idx === course.lessons.length - 1}
              onClick={() => go(course, course.lessons[idx + 1])}
            >
              Próxima aula
              <ArrowRight />
            </button>
          </div>
        </div>
        <aside className="ac-stack">
          {outline}
          <ExamPanel
            course={course}
            data={data}
            update={update}
            key={course.id}
          />
          <LessonTutor
            key={lesson.id}
            courseId={course.id}
            lesson={lesson}
            support={data.support}
          />
        </aside>
      </div>
    </>
  );
}

export function Academy({ brand }: { brand: string }) {
  const params = useSearchParams(),
    [data, setData] = useState<StudentData>(),
    [error, setError] = useState(false),
    [retry, setRetry] = useState(0),
    [filter, setFilter] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    load(undefined, controller.signal)
      .then(setData)
      .catch(() => {
        if (!controller.signal.aborted) setError(true);
      });
    return () => controller.abort();
  }, [retry]);
  const examRequested = params.get("vista") === "prova" ? params.get("curso") : null;
  const loaded = !!data;
  useEffect(() => {
    if (!loaded || !examRequested) return;
    const node = document.getElementById("ac-final-exam");
    node?.focus({ preventScroll: true });
    node?.scrollIntoView({ block: "start" });
  }, [examRequested, loaded]);
  if (!data)
    return (
      <div role="status" className="ac-box">
        {error ? (
          <button
            onClick={() => {
              setError(false);
              setRetry(retry + 1);
            }}
          >
            Falha ao carregar cursos. Tentar novamente
          </button>
        ) : (
          "Carregando cursos…"
        )}
      </div>
    );
  const { courses, certificates, progress } = data;
  const accessible = courses.filter((c) => c.accessible);
  const course = courses.find((c) => c.id === params.get("curso"));
  const lesson = course?.lessons.find((l) => l.id === params.get("aula"));
  const award = certificates.find((c) => c.id === params.get("certificado"));
  const sections = ["meus", "catalogo", "certificados"];
  const tab = Math.max(0, sections.indexOf(params.get("vista") ?? ""));
  const exams = data.exams;
  function activity(c: Course) {
    const rows = progress.filter((p) => p.courseId === c.id);
    const done = new Set(rows.filter((p) => p.done).map((p) => p.lessonId));
    const count = c.lessons.filter((l) => done.has(l.id)).length;
    const exam = exams?.[c.id];
    const passed = exam?.scores.some((s) => s >= exam.minimum) ?? false;
    const percent = c.lessonCount
      ? Math.floor(
          (100 * (count + Number(passed))) / (c.lessonCount + Number(!!exam)),
        )
      : 0;
    const recent = rows.find((p) => !p.done && p.seconds > 0);
    const next =
      c.lessons.find((l) => l.id === recent?.lessonId) ??
      c.lessons.find((l) => !done.has(l.id)) ??
      c.lessons[0];
    return {
      count,
      percent,
      next,
      done,
      latest: Math.max(0, ...rows.map((p) => Date.parse(p.updatedAt))),
    };
  }
  const [suggestion, alternative] = nextSteps(data);
  const hero = suggestion?.course;
  function openExam(c: Course) {
    if (c === course) {
      const exam = document.getElementById("ac-final-exam");
      exam?.focus({ preventScroll: true });
      exam?.scrollIntoView({ block: "start" });
    } else {
      void go(c, undefined, "prova");
    }
  }
  function feature(c: Course, detail = false) {
    const { next, count, percent, latest } = activity(c);
    const exam = exams?.[c.id];
    const exhausted = !!exam && count === c.lessonCount && percent < 100 && exam.scores.length >= exam.limit;
    const pendingExam = count === c.lessonCount && percent < 100 && !!exam;
    return (
      <section className="ac-feature">
        <div className="ac-stack">
          <strong>
            {detail ? c.category : suggestion?.reason}
          </strong>
          <h2>{c.title}</h2>
          <p>{detail ? c.description : pendingExam ? "Prova final" : next?.title}</p>
          {c.accessible && next ? (
            <>
              <span>
                {count} de {c.lessonCount}{" "}
                {c.lessonCount === 1 ? "aula concluída" : "aulas concluídas"} ·{" "}
                {percent}%
              </span>
              <progress aria-label="Progresso" value={percent} max={100} />
              <div className="ac-row">
                <button onClick={() => pendingExam && !exhausted ? openExam(c) : go(c, next)}>
                  <CirclePlay />
                  {percent === 100 || exhausted
                    ? "Rever curso"
                    : count === c.lessonCount
                      ? "Fazer prova"
                      : count || latest
                        ? "Continuar aula"
                        : "Iniciar curso"}
                </button>
                {!detail && (
                  <button onClick={() => go(c)}>
                    Ver curso <ArrowRight />
                  </button>
                )}
              </div>
            </>
          ) : (
            <span>
              <LockKeyhole />{" "}
              {c.accessible
                ? "Aulas em preparação"
                : "Consulte sua equipe para liberar este curso."}
            </span>
          )}
        </div>
        <Art course={c} />
      </section>
    );
  }
  function outline(c: Course) {
    const { percent, done } = activity(c);
    const groups = c.lessons.reduce<{ name: string; items: Lesson[] }[]>(
      (acc, l) => {
        if (acc.at(-1)?.name !== l.module)
          acc.push({ name: l.module, items: [] });
        acc.at(-1)?.items.push(l);
        return acc;
      },
      [],
    );
    return (
      <section className="ac-box">
        <div className="ac-row">
          <h2>Aulas do curso</h2>
          <span className="ac-pill">{percent}%</span>
        </div>
        <progress value={percent} max={100} aria-label="Progresso" />
        {groups.map(({ name, items }, i) => (
          <details key={i} open={!lesson || items.includes(lesson)}>
            <summary>
              {i + 1}. {name || "Aulas"} · {items.length}
            </summary>
            {items.map((l) => (
              <button
                key={l.id}
                aria-current={l === lesson ? "step" : undefined}
                onClick={() => go(c, l)}
              >
                {done.has(l.id) ? (
                  <CheckCircle2 aria-label="Concluída" />
                ) : (
                  <CirclePlay />
                )}
                {l.title}
                <small>{l.minutes} min</small>
              </button>
            ))}
          </details>
        ))}
      </section>
    );
  }
  function card(c: Course) {
    const { percent } = activity(c);
    return (
      <button
        className="ac-card"
        key={c.id}
        onClick={() => go(c, undefined, sections[tab])}
      >
        <Art course={c} />
        <span className="ac-stack">
          <small>{c.category}</small>
          <strong>{c.title}</strong>
          <small>{c.instructor}</small>
          {c.accessible ? (
            <>
              <span>
                {c.lessonCount} {c.lessonCount === 1 ? "aula" : "aulas"} ·{" "}
                {percent}%
              </span>
              <progress aria-label="Progresso" value={percent} max={100} />
            </>
          ) : (
            <span>
              <LockKeyhole /> Acesso restrito
            </span>
          )}
        </span>
      </button>
    );
  }
  const list =
    tab === 1
      ? courses.filter((c) =>
          [c.category, c.title, c.instructor, c.description]
            .join(" ")
            .toLowerCase()
            .includes(filter.trim().toLowerCase()),
        )
      : accessible.filter((c) => c !== hero && !c.path && !c.prerequisite);
  return (
    <div className="academy ac-stack" tabIndex={-1}>
      {award ? (
        <AwardSheet award={award} brand={brand} />
      ) : course && lesson && course.accessible ? (
        <Player
          key={course.id + lesson.id}
          course={course}
          lesson={lesson}
          data={data}
          update={setData}
          outline={outline(course)}
        />
      ) : course ? (
        <>
          <button onClick={() => go(undefined, undefined, sections[tab])}>
            <ArrowLeft />
            Voltar aos cursos
          </button>
          {feature(course, true)}
          <div className="ac-box">
            {course.instructor && (
              <strong>Instrutor · {course.instructor}</strong>
            )}
            <p>
              {course.minutes} min · {course.lessonCount}{" "}
              {course.lessonCount === 1 ? "aula" : "aulas"}{" "}
              {course.certificate && "· Com certificado"}
            </p>
          </div>
          {course.accessible && exams?.[course.id] && (
            <div id="ac-final-exam" tabIndex={-1}>
              <ExamPanel course={course} data={data} update={setData} key={course.id} />
            </div>
          )}
          {course.accessible && outline(course)}
        </>
      ) : (
        <>
          <div className="ac-row">
            <div>
              <h1>{brand} Academy</h1>
              <p>Olá, {data.name}! Continue aprendendo no seu ritmo.</p>
            </div>
            <span className="ac-pill">
              {accessible.length} {accessible.length === 1 ? "curso" : "cursos"}{" "}
              · {certificates.length}{" "}
              {certificates.length === 1 ? "certificado" : "certificados"}
            </span>
          </div>
          <CommerceBrand />
          {tabs(
            ["Meus cursos", "Catálogo", "Certificados"],
            [<GraduationCap key="c" />, <Grid2X2 key="g" />, <Award key="a" />],
            tab,
            (i) => {
              setFilter("");
              go(undefined, undefined, sections[i]);
            },
          )}
          {tab === 2 ? (
            certificates.length ? (
              <section className="ac-box">
                <h2>Certificados emitidos</h2>
                <div className="ac-awards">
                  {certificates.map((a) => (
                    <button
                      key={a.id}
                      className="ac-award-card"
                      onClick={() =>
                        go(undefined, undefined, "certificados", a)
                      }
                    >
                      <span className="ac-award-emblem">
                        <Award />
                      </span>
                      <span className="ac-award-body">
                        <small>
                          {courses.find((c) => c.id === a.courseId)?.path ||
                            "Curso concluído"}
                        </small>
                        <strong>{a.title}</strong>
                        <small>
                          {a.minutes} min · Emitido em{" "}
                          {new Date(a.issuedAt).toLocaleDateString("pt-BR", {
                            timeZone: "America/Sao_Paulo",
                          })}
                        </small>
                      </span>
                      <span className="ac-open">
                        Ver certificado <ArrowRight />
                      </span>
                    </button>
                  ))}
                </div>
              </section>
            ) : (
              <p className="ac-box">
                Conclua um curso com certificado para vê-lo aqui.
              </p>
            )
          ) : (
            <>
              {tab === 0 && hero && feature(hero)}
              {tab === 0 && <StudyGoal />}
              {tab === 0 && alternative && (
                <div className="ac-box">
                  <div className="ac-row">
                    <div className="min-w-0">
                      <small>Outra sugestão para você</small>
                      <h2 className="block">{alternative.course.title}</h2>
                      <p>{alternative.reason}{alternative.lesson && " · " + alternative.lesson.title}</p>
                    </div>
                    <button className="portal-button"
                      onClick={() => alternative.lesson ? go(alternative.course, alternative.lesson) : openExam(alternative.course)}>
                      {alternative.lesson ? "Abrir aula" : "Ver prova"} <ArrowRight />
                    </button>
                  </div>
                </div>
              )}
              {tab === 0 && <LearningPaths data={data} />}
              {tab === 1 && <CommerceShop />}
              {tab === 1 ? (
                <input
                  type="search"
                  aria-label="Buscar cursos"
                  placeholder="Buscar curso, categoria ou instrutor"
                  value={filter}
                  onChange={(e) => setFilter(e.target.value)}
                />
              ) : (
                <div className="ac-row">
                  {list.length > 0 && <h2>Cursos individuais</h2>}
                  <button onClick={() => go(undefined, undefined, "catalogo")}>
                    <BookOpen />
                    Ver catálogo
                  </button>
                </div>
              )}
              {list.length ? (
                <div className="ac-grid">{list.map(card)}</div>
              ) : tab === 1 || !accessible.length ? (
                <p className="ac-box">
                  {tab === 1
                    ? "Nenhum curso encontrado."
                    : "Você ainda não tem treinamentos liberados."}
                </p>
              ) : null}
            </>
          )}
        </>
      )}
    </div>
  );
}
