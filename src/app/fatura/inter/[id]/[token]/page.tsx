import Image from "next/image";
import { notFound } from "next/navigation";
import { Barcode, CheckCircle2, Download, ReceiptText, ShieldCheck, QrCode } from "lucide-react";
import QRCode from "qrcode";
import { publicInvoice, type PaymentParams } from "@/server/inter/public";
import { CopyCode } from "./copy";
import s from "./invoice.module.css";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "Fatura",
  robots: { index: false, follow: false },
  referrer: "no-referrer" as const,
};
export default async function InvoicePage({ params }: { params: Promise<PaymentParams> }) {
  const address = await params;
  const invoice = await publicInvoice(address);
  if (!invoice) notFound();
  const { business, description, amount, due, reference, paid, available, codes, simulated, environment } =
    invoice;
  const qr = codes?.pix
    ? await QRCode.toDataURL(codes.pix, { width: 240, margin: 3 }).catch(() => null)
    : null;
  return (
    <main className={s.page}>
      <article className={s.invoice}>
        {environment === "sandbox" && (
          <aside>{simulated ? "Simulação local" : "Ambiente de testes"} · Sem validade para pagamento</aside>
        )}
        <header>
          <div>
            <ReceiptText size={20} aria-hidden />
            {business}
          </div>
          <h1>{description}</h1>
          <strong>{(amount / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}</strong>
          <p>Vencimento em {due.split("-").reverse().join("/")}</p>
        </header>
        {paid ? (
          <section>
            <h2>
              <CheckCircle2 />
              Pagamento confirmado
            </h2>
            <p>Esta fatura já foi paga.</p>
          </section>
        ) : !available ? (
          <section>
            <h2>Pagamento indisponível</h2>
            <p>Solicite uma atualização da fatura à empresa.</p>
          </section>
        ) : simulated ? (
          <section>
            <h2>
              <QrCode />
              Pix e boleto
            </h2>
            <p>
              Esta prévia não gera códigos bancários. Em uma cobrança real, as opções de pagamento confirmadas
              pelo Inter aparecem aqui.
            </p>
          </section>
        ) : codes ? (
          <>
            {codes.pix && (
              <section>
                <h2>
                  <QrCode />
                  Pix
                </h2>
                <p>Escaneie o QR Code ou copie o código para o aplicativo do seu banco.</p>
                {qr && <Image unoptimized src={qr} alt="QR Code Pix da fatura" width={212} height={212} />}
                <CopyCode label="Pix" text={codes.pix} />
              </section>
            )}
            <section>
              <h2>
                <Barcode />
                Boleto bancário
              </h2>
              <CopyCode label="linha digitável" text={codes.line} />
              <a href={`/fatura/inter/${address.id}/${address.token}/pdf`} download>
                <Download size={16} />
                Baixar boleto em PDF
              </a>
            </section>
            <section>
              <h2>
                <ShieldCheck />
                Antes de pagar
              </h2>
              <p>
                Confira o beneficiário e o valor no aplicativo do seu banco.
                {codes.pix ? " Pague apenas uma vez, por Pix ou boleto." : ""}
              </p>
            </section>
          </>
        ) : null}
        <footer>Banco Inter · Fatura {reference}</footer>
      </article>
    </main>
  );
}
