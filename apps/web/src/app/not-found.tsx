import { SiteLayout } from "@/components/layout/site-header";
import { ButtonLink } from "@/components/ui/primitives";
import { EmptyState } from "@/components/ui/states";
import { t } from "@/lib/i18n";

export default function NotFound() {
  return (
    <SiteLayout>
      <div className="card">
        <EmptyState
          title="ไม่พบหน้าที่ต้องการ"
          action={<ButtonLink href="/">{t.route.backToSearch}</ButtonLink>}
        />
      </div>
    </SiteLayout>
  );
}
