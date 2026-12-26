import { redirect } from "next/navigation";
import { LegalLinks } from "@/components/layout/legal-links";
import { PlatformBrand } from "@/components/layout/platform-brand";
import { LegacyNotice } from "@/features/legacy/legacy-import";
import { platformUser } from "@/server/auth/platform-session";

export default async function AccountLayout({ children }: { children: React.ReactNode }) {
  if (await platformUser()) redirect("/");
  return <main className="gw-auth">
    <div className="gw-auth-main"><PlatformBrand /><div className="gw-auth-content">{children}<LegacyNotice /><LegalLinks /></div></div>
    <aside className="gw-auth-editorial">
      <div className="gw-auth-note">
        <span className="gw-auth-sample" lang="en">curiosity<span>.</span></span>
        <span className="gw-auth-translation">curiosidade <span>·</span> substantivo</span>
        <h2>Uma palavra leva à próxima.</h2>
        <p>Aprenda inglês no seu ritmo, com desafios curtos e revisões na hora certa.</p>
      </div>
    </aside>
  </main>;
}
