import Link from "next/link";
import { MailForm } from "@/features/auth/mail-form";
import { mailReady } from "@/server/mail";
export const metadata = { title: "Recuperar senha · GuessWord", robots: { index: false }, referrer: "no-referrer" as const };
export default function Page() {
  return <><h1>Recuperar senha</h1>
    <div className="gw-panel"><MailForm mode="request" ready={mailReady} /></div>
    <p><Link className="gw-text-link" href="/login">Voltar ao login</Link></p>
  </>;
}
