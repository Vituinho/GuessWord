import Link from "next/link";

export function LegalLinks() {
  return <nav className="gw-legal-links" aria-label="Informações legais">
    <Link href="/privacidade">Privacidade</Link>
    <Link href="/excluir-conta">Excluir conta</Link>
  </nav>;
}
