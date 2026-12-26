import Link from "next/link";
import { MailForm } from "@/features/auth/mail-form";
import { RecoverAccount } from "@/features/auth/recovery-codes";
import { mailReady } from "@/server/mail";
export const metadata = { title: "Recuperar senha · GuessWord", robots: { index: false }, referrer: "no-referrer" as const };
export default function Page() {
  return <><h1>Recuperar senha</h1>
    <p>Use um dos códigos de recuperação que você gerou em Configurações.</p>
    <div className="gw-panel"><RecoverAccount /></div>
    {mailReady && <section className="gw-panel" aria-labelledby="mail-title">
      <h2 id="mail-title">Não tem um código?</h2>
      <p>Receba um link no e-mail da conta.</p>
      <MailForm mode="request" />
    </section>}
    <p className="gw-auth-switch"><Link href="/login">Voltar ao login</Link></p>
  </>;
}
