"use client";
import { useEffect, useState } from "react";

import { Central } from "./central";
import { MissionCenter } from "./mission-center";
export function AgentWorkspace({ initialTab }: { initialTab?: string }) {
  const [legacy, setLegacy] = useState<boolean>();
  useEffect(() => {
    const sync = () =>
      setLegacy(
        ["#custos", "#diagnostico", "#canais", "#laboratorio"].includes(
          location.hash,
        ),
      );
    sync();
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, [initialTab]);
  if (legacy === undefined) return <p role="status">Carregando equipe…</p>;
  return legacy || initialTab === "conhecimento" || initialTab === "equipe" ? (
    <Central knowledge={initialTab === "conhecimento"} onBack={()=>setLegacy(false)} />
  ) : (
    <MissionCenter initialTab={initialTab} />
  );
}
