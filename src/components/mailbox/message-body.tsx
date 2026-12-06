"use client";

import { useEffect, useState } from "react";
import { ImageIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { mailboxFetch } from "./api";
import styles from "./mailbox.module.css";

type Content = { html: string; hasRemoteImages: boolean };

export function MailMessageBody({ id, text, hasHtml, onSelect }: {
  id: string; text: string; hasHtml: boolean; onSelect: (text: string) => void;
}) {
  const [content, setContent] = useState<Content>();
  const [remote, setRemote] = useState(false);
  const [plain, setPlain] = useState(false);
  const [error, setError] = useState(false);

  useEffect(() => {
    if (!hasHtml || plain) return;
    let current = true;
    void mailboxFetch<Content>("/api/mailbox?html=" + encodeURIComponent(id) + (remote ? "&images=1" : ""))
      .then(value => {
        if (current) { setContent(value); setError(false); }
      })
      .catch(() => {
        if (current) setError(true);
      });
    return () => { current = false; };
  }, [hasHtml, id, plain, remote]);

  const showHtml = hasHtml && content && !plain;
  const showImages = remote && content?.hasRemoteImages;
  const source = showHtml ? `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">
    <meta name="referrer" content="no-referrer">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data: ${showImages ? "https:" : ""}; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <style>body{margin:12px;font:15px/1.5 system-ui,sans-serif;color:#202622;background:white;overflow-wrap:anywhere}
    img{max-width:100%;height:auto} table{max-width:100%} pre{white-space:pre-wrap}</style></head><body>${content.html}</body></html>` : "";

  return (
    <div>
      {hasHtml && (
        <div className={styles.htmlControls}>
          <Button size="sm" variant="outline" onClick={() => { onSelect(""); setPlain(value => !value); }}>
            {plain ? "Mostrar HTML" : "Mostrar texto"}
          </Button>
          {showHtml && content.hasRemoteImages && !remote && (
            <Button size="sm" variant="outline" onClick={() => setRemote(true)}>
              <ImageIcon size={15} aria-hidden /> Mostrar imagens externas
            </Button>
          )}
          {error && !plain && <span role="status">Não foi possível carregar o HTML. O texto está disponível abaixo.</span>}
        </div>
      )}
      {showHtml && <iframe className={styles.htmlBody} title="Conteúdo HTML do e-mail"
        sandbox="allow-popups allow-popups-to-escape-sandbox" referrerPolicy="no-referrer" srcDoc={source} />}
      {!showHtml && (
        <p className={styles.messageBody} onMouseUp={event => {
          const selection = window.getSelection();
          onSelect(selection?.anchorNode && event.currentTarget.contains(selection.anchorNode) ? selection.toString() : "");
        }}>{text}</p>
      )}
    </div>
  );
}
