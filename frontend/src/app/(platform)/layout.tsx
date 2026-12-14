import Link from "next/link";
import { Icon } from "@/components/layout/platform-icons";
import { PlatformBrand } from "@/components/layout/platform-brand";
import { PlatformNav, SectionName } from "@/components/layout/platform-nav";
import { requirePlatformUser } from "@/server/auth/platform-session";

export const metadata = { robots: { index: false, follow: false } };

export default async function PlatformLayout({ children }: { children: React.ReactNode }) {
  const user = await requirePlatformUser();
  return <div className="gw-shell">
    <a className="gw-skip" href="#conteudo">Ir para o conteúdo</a>
    <aside className="gw-sidebar"><PlatformBrand /><PlatformNav /></aside>
    <div className="gw-body">
      <header className="gw-header">
        <div className="gw-header-start"><PlatformNav mobile /><span className="gw-header-brand"><PlatformBrand /></span><span className="gw-section"><SectionName /></span></div>
        <Link href="/configuracoes" className="gw-account" aria-label={`Configurações de ${user.name}`}><span className="gw-avatar" aria-hidden="true">{user.name.trim().slice(0, 1).toUpperCase()}</span><span>{user.name}</span><Icon name="chevron" size={15} /></Link>
      </header>
      <main className="gw-content" id="conteudo" tabIndex={-1}>{children}</main>
    </div>
  </div>;
}
