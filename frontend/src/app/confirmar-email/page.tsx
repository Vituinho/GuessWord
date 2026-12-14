import Link from "next/link";
import { MailForm } from "@/features/auth/mail-form";

export const metadata = { title: "Confirmar e-mail · GuessWord", robots: { index: false }, referrer: "no-referrer" as const };
export default function Page() {
  return <main className="gw-auth-content"><h1>Confirmar e-mail</h1>
    <div className="gw-panel"><MailForm mode="confirm" /></div>
    <p><Link className="gw-text-link" href="/configuracoes">Ir para a conta</Link></p>
  </main>;
}
