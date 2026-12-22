import { notFound } from "next/navigation";
import { commerceViewer, adminData } from "@/server/commerce/admin";
import { todayInBrazil } from "@/server/asaas/types";
import { CommerceAdmin } from "@/components/commerce/admin";
import s from "@/components/commerce/admin.module.css";

export default async function Page() {
  const viewer = await commerceViewer();
  if (!viewer) notFound();
  const org = viewer.organizationId;
  return (
    <div className={s.page}>
      <div className={s.body}>
        <CommerceAdmin
          data={await adminData(org, false)}
          contracts={false}
          today={todayInBrazil()}
        />
      </div>
    </div>
  );
}
