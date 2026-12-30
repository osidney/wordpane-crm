"use client";

import { useState } from "react";
import { Copy } from "lucide-react";
import { Button } from "@/components/ui/button";

export function CopyConsultation({ url }: { url: string }) {
  const [message, setMessage] = useState("");
  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setMessage("Link copiado.");
    } catch {
      setMessage("Use a opção de copiar link do navegador no atalho de consulta.");
    }
  }
  return (
    <>
      <Button type="button" variant="outline" onClick={copy}>
        <Copy size={15} aria-hidden /> Copiar link de consulta
      </Button>
      <small role="status">{message}</small>
    </>
  );
}
