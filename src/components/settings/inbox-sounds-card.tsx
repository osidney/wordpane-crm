"use client";

import { Volume2, MessageCircle, UsersRound } from "lucide-react";
import { guardarSomCategoria, guardarSonido, useSomCategoria, useSonidoActivado } from "@/components/avisos-de-mensajes";
import { Switch } from "@/components/ui/switch";
import { CustomizationHeading } from "./customization-heading";
import styles from "./customization.module.css";

export function InboxSoundsCard() {
  const geral = useSonidoActivado();
  const individuais = useSomCategoria(false);
  const grupos = useSomCategoria(true);
  const options = [
    { title: "Sons do CRM", description: "Controle geral, sincronizado com a opção Som do chat no menu lateral.", icon: Volume2, checked: geral, change: guardarSonido },
    { title: "Conversas individuais", description: "Toque ao receber uma mensagem em uma conversa individual.", icon: MessageCircle, checked: individuais,
      change: (value: boolean) => guardarSomCategoria(false, value) },
    { title: "Grupos de WhatsApp", description: "Toque ao receber uma mensagem de grupo.", icon: UsersRound, checked: grupos,
      change: (value: boolean) => guardarSomCategoria(true, value) },
  ];

  return (
    <section className={styles.panel}>
      <CustomizationHeading icon={Volume2} title="Sons da caixa de entrada" description="Suas preferências são salvas neste navegador." />
      <div className={styles.body}>
        <ul className="divide-y divide-border">
          {options.map(({ title, description, icon: Icon, checked, change }) => (
            <li key={title} className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
              <span className="shrink-0 rounded-lg bg-brand-tint p-2 text-brand-ink"><Icon size={17} aria-hidden /></span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold">{title}</p>
                <p className="text-xs text-text-3">{description}</p>
              </div>
              <Switch label={title} size="sm" checked={checked} onCheckedChange={change} />
            </li>
          ))}
        </ul>
        {!geral && <p className="text-xs text-text-3">Os sons estão silenciados. As preferências por categoria serão usadas assim que você reativar o som geral.</p>}
      </div>
    </section>
  );
}
