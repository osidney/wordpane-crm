"use client";
import { useEffect, useRef, useState } from "react";
import {
  ShoppingBag,
  ChartNoAxesCombined,
  GraduationCap,
  BookOpen,
  Users,
  LayoutDashboard,
  Eye,
  Plus,
} from "lucide-react";
import type { AdminData, AdminAction, Course } from "@/lib/academy";
import { PageHeader } from "@/components/ui/page-header";
import { Button, buttonVariants } from "@/components/ui/button";
import { SectionPicker } from "@/components/ui/section-picker";
import { Dashboard } from "./dashboard";
import { Editor } from "./editor";
import { Access } from "./access";
import { CommerceAdmin } from "./commerce";
import { Insights } from "./insights";
const options = [
  { value: "resultados", label: "Visão geral", icon: LayoutDashboard },
  { value: "editor", label: "Editor de cursos", icon: BookOpen },
  { value: "acessos", label: "Matrículas e acessos", icon: Users },
  { value: "loja", label: "Loja e marca", icon: ShoppingBag },
  { value: "analise", label: "Aprendizagem", icon: ChartNoAxesCombined },
] as const;
type Tab = (typeof options)[number]["value"];
async function request(body?: AdminAction) {
  const r = await fetch(
    "/api/academy",
    body
      ? {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(body),
        }
      : { cache: "no-store" },
  );
  const result = await r.json().catch(() => null);
  if (!r.ok || !result?.courses)
    throw new Error(
      result?.error?.message || "Não foi possível consultar os cursos.",
    );
  return result as AdminData & { warning?: string };
}
export function Courses({
  initial,
  canSend,
}: {
  initial?: string;
  canSend: boolean;
}) {
  const [tab, setTab] = useState<Tab>(
    options.find((o) => o.value === initial)?.value ?? "resultados",
  );
  const [data, setData] = useState<AdminData>();
  const [revision, reset] = useState(0);
  const [current, select] = useState<Course>();
  const [busy, setBusy] = useState(false);
  const [message, notice] = useState("");
  const [error, fail] = useState("");
  const [retry, refresh] = useState(0);
  const guard = useRef(async () => true);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let live = true;
    request()
      .then((d) => {
        if (live) {
          setData(d);
          select(d.courses[0]);
        }
      })
      .catch((e) => {
        if (live) fail(e.message);
      });
    return () => {
      live = false;
    };
  }, [retry]);
  async function mutate(body: AdminAction) {
    if (busy) return null;
    setBusy(true);
    notice("");
    fail("");
    try {
      const d = await request(body);
      setData(d);
      notice(
        d.warning ||
          {
            save: "Curso salvo.",
            grant: "Acesso registrado.",
            revoke: "Regra de acesso removida.",
          }[body.action],
      );
      return d;
    } catch (e) {
      fail(e instanceof Error ? e.message : "Não foi possível salvar.");
      return null;
    } finally {
      setBusy(false);
      root.current?.scrollTo(0, 0);
    }
  }
  async function move(next: Tab, course: Course | null | undefined = current) {
    if (busy || !(await guard.current())) return;
    guard.current = async () => true;
    notice("");
    fail("");
    setTab(next);
    reset((i) => i + 1);
    select(course ?? undefined);
    root.current?.scrollTo(0, 0);
  }
  return (
    <div
      ref={root}
      className="h-full min-h-0 overflow-y-auto overscroll-contain"
    >
      <div className="mx-auto max-w-7xl space-y-5 p-3 text-sm [overflow-wrap:anywhere] md:p-6">
        <PageHeader
          icon={GraduationCap}
          title="Cursos e treinamentos"
          description="Acompanhe o progresso dos clientes e gerencie o acesso aos cursos."
          actions={
            <>
              <a
                className={buttonVariants({ variant: "outline" })}
                href="/portal?guia=cursos"
                target="_blank"
                rel="noopener noreferrer"
              >
                <Eye size={16} />
                Portal do aluno
              </a>
              {data && (
                <Button
                  disabled={busy}
                  onClick={() => {
                    move("editor", null);
                  }}
                >
                  <Plus size={16} />
                  Novo curso
                </Button>
              )}
            </>
          }
        />
        {error && (
          <p
            role="alert"
            className="rounded-xl border bg-card p-3 text-destructive"
          >
            {error}{" "}
            {!data && (
              <Button
                variant="outline"
                onClick={() => {
                  fail("");
                  refresh((v) => v + 1);
                }}
              >
                Tentar novamente
              </Button>
            )}
          </p>
        )}
        {(message || busy || (!data && !error)) && (
          <p
            role="status"
            className="rounded-xl bg-brand-tint p-3 text-brand-text"
          >
            {busy ? "Salvando…" : message || "Carregando cursos…"}
          </p>
        )}
        {data && (
          <fieldset className="min-w-0 space-y-4" disabled={busy}>
            <SectionPicker<Tab>
              options={options}
              value={tab}
              label="Cursos"
              onChange={(t) => {
                if (t !== tab) move(t);
              }}
            >
              <div className="grid grid-cols-2 lg:grid-cols-5 rounded-xl bg-subtle p-1">
                {options.map(({ value, label, icon: Icon }) => (
                  <Button
                    key={value}
                    variant="ghost"
                    className={
                      tab === value ? "bg-card text-brand-text shadow-sm" : ""
                    }
                    aria-pressed={tab === value}
                    onClick={() => {
                      if (value !== tab) move(value);
                    }}
                  >
                    <Icon size={16} />
                    {label}
                  </Button>
                ))}
              </div>
            </SectionPicker>
            {tab === "loja" ? (
              <CommerceAdmin />
            ) : tab === "analise" ? (
              <Insights />
            ) : tab === "resultados" ? (
              <Dashboard
                data={data}
                edit={(c) => move("editor", c)}
                access={() => move("acessos")}
              />
            ) : tab === "editor" ? (
              <Editor
                key={revision + (current?.updatedAt ?? "new")}
                course={current}
                select={(c) => move("editor", c)}
                guard={guard}
                saved={select}
                data={data}
                mutate={mutate}
                access={() => move("acessos")}
              />
            ) : (
              <Access
                busy={busy}
                canSend={canSend}
                data={data}
                mutate={mutate}
                current={current}
              />
            )}
          </fieldset>
        )}
      </div>
    </div>
  );
}
