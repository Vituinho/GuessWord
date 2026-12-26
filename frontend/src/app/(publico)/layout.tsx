import Link from "next/link";
import { LegalLinks } from "@/components/layout/legal-links";
import { PlatformBrand } from "@/components/layout/platform-brand";

export default function PublicLayout({ children }: { children: React.ReactNode }) {
  return <>
    <a className="gw-skip" href="#conteudo">Ir para o conteúdo</a>
    <header className="gw-header"><PlatformBrand /><Link className="gw-text-link" href="/">Abrir o GuessWord</Link></header>
    <main className="gw-content gw-legal" id="conteudo" tabIndex={-1}>{children}</main>
    <footer className="gw-content"><LegalLinks /></footer>
  </>;
}
