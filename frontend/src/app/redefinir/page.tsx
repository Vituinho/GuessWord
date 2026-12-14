import Link from "next/link";
import { MailForm } from "@/features/auth/mail-form";

export const metadata = { title: "Redefinir senha · GuessWord", robots: { index: false }, referrer: "no-referrer" as const };
export default function Page() {
  return <main className="gw-auth-content"><h1>Redefinir senha</h1>
    <div className="gw-panel"><MailForm mode="reset" /></div>
    <p><Link className="gw-text-link" href="/login">Entrar</Link></p>
  </main>;
}
