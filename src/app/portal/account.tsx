import type { ReactNode } from "react";
import Link from "next/link";
import {
  BadgeCheck,
  ContactRound,
  Share2,
  ShieldCheck,
  MessageCircle,
  KeyRound,
  Globe,
  Instagram,
  Facebook,
  Linkedin,
  Youtube,
} from "lucide-react";
import { readContactProfile } from "@/server/contact-profile";
import { portalPicture } from "@/server/customer-portal/avatar";
import type { PortalMember } from "@/server/customer-portal/access";
import { socialLabels } from "@/lib/contact-profile";
import { PortalForm } from "@/components/customer-portal/forms";
import { updateSocials } from "./account-actions";
import { AvatarImage, PhotoEditor } from "./account-controls";
import css from "./account.module.css";

export async function PortalAvatar({
  member,
  size = 40,
}: {
  member: PortalMember;
  size?: number;
}) {
  const { custom, linked } = await portalPicture(member);
  const src = custom ?? (linked === "whatsapp" ? "/portal/avatar" : null);
  const initials = (member.role === "manager" ? member.name : member.email)
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((s) => s.charAt(0))
    .join("")
    .toUpperCase();
  return <AvatarImage src={src} initials={initials} size={size} />;
}
const base = "/portal?guia=cadastro";
const roles = {
  manager: "Gestor do cadastro",
  support: "Suporte",
  finance: "Financeiro",
};
const channels: Record<string, string> = {
  whatsapp: "WhatsApp",
  messenger: "Messenger",
  ...socialLabels,
};
const icons: Record<string, typeof Globe> = {
  whatsapp: MessageCircle,
  messenger: MessageCircle,
  instagram: Instagram,
  facebook: Facebook,
  linkedin: Linkedin,
  youtube: Youtube,
};
function Channel({
  id,
  text,
  verified = false,
}: {
  id: string;
  text: string;
  verified?: boolean;
}) {
  const Icon = icons[id] ?? Globe;
  return (
    <div className={css.channel}>
      <span className={css.icon}>
        <Icon size={20} />
      </span>
      <div>
        <strong>{channels[id]}</strong>
        <small>{text}</small>
      </div>
      <span className={css.chip + " " + (verified ? "" : css.reported)}>
        {verified ? "Vinculado" : "Informado"}
      </span>
    </div>
  );
}

export async function AccountPanel({
  member,
  children,
  security,
  aba,
  details,
}: {
  member: PortalMember;
  children: ReactNode;
  security: ReactNode;
  aba?: string;
  details?: Awaited<ReturnType<typeof readContactProfile>>;
}) {
  const manager = member.role === "manager";
  const tab =
    aba === "seguranca"
      ? "seguranca"
      : manager && aba === "canais"
        ? "canais"
        : "perfil";
  const [{ custom, linked }, record] = await Promise.all([
    portalPicture(member),
    manager && tab !== "seguranca"
      ? (details ?? readContactProfile(member.org, member.contactId))
      : null,
  ]);
  const personal = record
    ? [
        ["Empresa", record.profile.companyName],
        ["Telefone", record.contact.phone],
        [
          record.profile.cpfCnpj.length === 11 ? "CPF" : "CNPJ",
          record.profile.cpfCnpj
            ? "••••••" + record.profile.cpfCnpj.slice(-4)
            : "",
        ],
        ["Site", record.profile.website],
      ].filter(([, v]) => !!v)
    : [];
  const socials = record?.profile.socials ?? {};
  const informed = Object.entries(socials).filter(([, url]) => !!url);
  const connections = record && (
    <section className={css.panel}>
      <div className={css.row}>
        <h2 className={css.heading}>
          <Share2 size={18} />
          Canais e redes
        </h2>
        {tab === "perfil" && <Link href={base + "&aba=canais"}>Gerenciar</Link>}
      </div>
      {linked && (
        <Channel
          id={linked}
          text={
            linked === "whatsapp" && record.contact.phone
              ? "+" + record.contact.phone.replace(/^\+/, "")
              : "Conversa vinculada ao cadastro"
          }
          verified
        />
      )}
      {informed.map(([id, url]) => (
        <Channel key={id} id={id} text={url!} />
      ))}
      {!linked && !informed.length && (
        <p>Sem canais vinculados ou perfis informados.</p>
      )}
    </section>
  );
  return (
    <div className="portal-stack">
      <section className={css.banner}>
        <div className={css.person}>
          <PortalAvatar member={member} size={84} />
          <div>
            <strong>{member.name}</strong>
            <p>{member.email}</p>
            <span className={css.chip}>
              <BadgeCheck size={15} />
              {roles[member.role]}
            </span>
          </div>
        </div>
        <PhotoEditor custom={!!custom} whatsapp={linked === "whatsapp"} />
      </section>
      <nav aria-label="Minha conta" className={css.nav}>
        <Link href={base} aria-current={tab === "perfil" ? "page" : undefined}>
          <ContactRound size={17} />
          Dados pessoais
        </Link>
        {manager && (
          <Link
            href={base + "&aba=canais"}
            aria-current={tab === "canais" ? "page" : undefined}
          >
            <Share2 size={17} />
            Canais e redes
          </Link>
        )}
        <Link
          href={base + "&aba=seguranca"}
          aria-current={tab === "seguranca" ? "page" : undefined}
        >
          <ShieldCheck size={17} />
          Segurança
        </Link>
      </nav>
      {tab === "seguranca" ? (
        security
      ) : tab === "canais" && record ? (
        <div className={css.grid}>
          <section className={css.panel}>
            <h2 className={css.heading}>
              <Globe size={18} />
              Perfis sociais
            </h2>
            <p>
              Adicionar um link atualiza o cadastro da empresa. Isso não vincula
              contas nem libera acesso a mensagens.
            </p>
            <PortalForm label="Salvar perfis" action={updateSocials}>
              <input type="hidden" name="revision" value={record.revision} />
              <div className="portal-form-grid">
                {(
                  Object.keys(socialLabels) as (keyof typeof socialLabels)[]
                ).map((id) => (
                  <label key={id}>
                    {socialLabels[id]}
                    <input
                      name={id}
                      maxLength={1000}
                      placeholder="https://"
                      defaultValue={socials[id] ?? ""}
                    />
                  </label>
                ))}
              </div>
            </PortalForm>
          </section>
          {connections}
        </div>
      ) : (
        <div className={css.grid}>
          <div>{children}</div>
          <div className="portal-stack">
            {personal.length > 0 && (
              <section className={css.panel}>
                <h2 className={css.heading}>
                  <ContactRound size={18} />
                  Identificação
                </h2>
                <dl>
                  {personal.map(([label, value]) => (
                    <div className={css.channel} key={label}>
                      <dt>{label}</dt>
                      <dd>
                        <strong>{value}</strong>
                      </dd>
                    </div>
                  ))}
                </dl>
              </section>
            )}
            {connections}
            <section className={css.panel}>
              <div className={css.row}>
                <h2 className={css.heading}>
                  <ShieldCheck size={18} />
                  Segurança
                </h2>
                <Link href={base + "&aba=seguranca"}>Gerenciar acesso</Link>
              </div>
              <div className={css.channel}>
                <span className={css.icon}>
                  <KeyRound size={18} />
                </span>
                <div>
                  <strong>E-mail de acesso</strong>
                  <small>{member.email}</small>
                </div>
              </div>
            </section>
          </div>
        </div>
      )}
    </div>
  );
}
