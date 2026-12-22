import { Award, QrCode } from "lucide-react";
import type { CSSProperties, ReactNode } from "react";
import type { Certificate, CertificateDesign } from "@/lib/academy";
import "./certificate.css";

export const defaultDesign: CertificateDesign = {
  style: "classic",
  heading: "",
  issuer: "",
  color: "#105544",
};
export function CertificatePaper({
  award,
  brand,
  code,
}: {
  award: Certificate;
  brand: string;
  code?: ReactNode;
}) {
  const design = award.design ?? defaultDesign;
  const issuer = design.issuer || brand;
  return (
    <div className="diploma-frame">
      <article
        className={
          "diploma " +
          design.style +
          ([
            award.student,
            award.title,
            award.statement,
            award.signature,
            issuer,
            design.heading,
          ].join("").length > 185
            ? " dense"
            : "")
        }
        style={{ "--seal": design.color } as CSSProperties}
      >
        <div className="dp-head">
          <div className="dp-brand">
            <span role="img" aria-label="Marca" />
            {issuer}
          </div>
          <div className="dp-medal">
            <Award aria-hidden />
          </div>
        </div>
        <div className="dp-title">
          {design.heading || "Certificado de conclusão"}
        </div>
        <div className="dp-body">
          <div>Certificamos que</div>
          <strong className="dp-name">{award.student}</strong>
          <div>concluiu o curso</div>
          <strong className="dp-course">{award.title}</strong>
          <div>
            {award.minutes > 0 && (
              <>
                Carga horária de {award.minutes}{" "}
                {award.minutes === 1 ? "minuto" : "minutos"} ·{" "}
              </>
            )}{" "}
            {new Date(award.issuedAt).toLocaleDateString("pt-BR", {
              dateStyle: "long",
              timeZone: "America/Sao_Paulo",
            })}
          </div>
          {award.statement && <div className="dp-note">{award.statement}</div>}
        </div>
        <div className="dp-foot">
          <div className="dp-sign">
            <strong>{award.signature || award.instructor || issuer}</strong>
            {award.signature && award.instructor
              ? "Instrutor · " + award.instructor
              : award.signature
                ? "Responsável"
                : award.instructor
                  ? "Instrutor responsável"
                  : "Instituição"}
          </div>
          {code ?? (
            <div className="dp-qr">
              <QrCode />
              Prévia · sem validade
            </div>
          )}
        </div>
      </article>
    </div>
  );
}
