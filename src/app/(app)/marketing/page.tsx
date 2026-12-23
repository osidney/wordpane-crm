import { paidSetup } from "@/server/marketing/paid-query";
import { isProvider } from "@/lib/marketing";
import { legacySocialLink } from "@/lib/social-hub";
import { notFound, redirect } from "next/navigation";
import { marketingOwner, accountList } from "@/server/marketing/access";
import { getBranding } from "@/server/branding";
import { getMarketingReport } from "@/server/marketing/analytics";
import { Marketing } from "@/components/marketing";
import { Reports } from "@/components/marketing-reports";
export const dynamic = "force-dynamic";
export default async function MarketingPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const s = await marketingOwner();
  if (!s) notFound();
  const org = s.organizationId;
  const q = await searchParams;
  const legacy = legacySocialLink(q);
  if (legacy) redirect(legacy);
  if (q.section === "organic" && !q.adsError) redirect("/redes-sociais?section=desempenho");
  const [accounts, brand] = await Promise.all([
    accountList(org),
    getBranding(org),
  ]);
  const days = q.days === "7" ? 7 : q.days === "90" ? 90 : 30;
  const provider = isProvider(q.provider) ? q.provider : undefined;
  const selected = accounts.find(
    (a) => a.id === q.account && a.provider === provider,
  );
  if (q.account && !selected) notFound();
  const currency =
    selected?.currency ??
    accounts.find((a) => a.currency === q.currency)?.currency ??
    (accounts.some((a) => a.currency === brand.currency)
      ? brand.currency
      : (accounts[0]?.currency ?? brand.currency));
  const account = selected?.id;
  const adsError =
    typeof q.adsError === "string" &&
    ["setup", "access", "auth", "simulator"].includes(q.adsError)
      ? q.adsError
      : undefined;
  const section = adsError
    ? "accounts"
    : typeof q.section === "string"
      ? q.section
      : undefined;
  const data = await getMarketingReport(
    org,
    days,
    currency,
    false,
    undefined,
    provider,
    account,
  );
  return (
    <Marketing
      key={JSON.stringify([
        days,
        currency,
        provider,
        account,
        section,
        adsError,
      ])}
      setup={await paidSetup(org, data, days, provider, account)}
      brandName={brand.name}
      data={data}
      accounts={accounts}
      owner
      allowWrites={
        process.env.MARKETING_ZERNIO_WRITES === "1" &&
        process.env.WORDPANE_LOCAL_SIMULATOR !== "1"
      }
      days={days}
      provider={provider}
      account={account}
      section={section}
      adsError={adsError}
      reports={
        <Reports
          days={days}
          currency={currency}
          provider={provider}
          account={account}
        />
      }
    />
  );
}
