import { redirect } from "next/navigation";
import { PlatformBrand } from "@/components/layout/platform-brand";
import { platformUser } from "@/server/auth/platform-session";

export default async function AccountLayout({ children }: { children: React.ReactNode }) {
  if (await platformUser()) redirect("/");
  return <main className="gw-auth">
    <div className="gw-auth-main"><PlatformBrand /><div className="gw-auth-content">{children}</div></div>
    <aside className="gw-auth-editorial">
      <div className="gw-auth-note"><span className="gw-auth-sample" lang="en">curiosity<span>.</span></span><span className="gw-auth-translation">curiosidade <span>·</span> substantivo</span></div>
      <div><h2>Uma palavra leva à próxima.</h2><p>Estude vocabulário em inglês, revise o que aprendeu e acompanhe seu progresso.</p></div>
    </aside>
  </main>;
}
