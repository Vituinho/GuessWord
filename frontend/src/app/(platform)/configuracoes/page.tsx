import Link from "next/link";
import { LegalLinks } from "@/components/layout/legal-links";
import { MailForm } from "@/features/auth/mail-form";
import { mailReady } from "@/server/mail";
import { EditName, GoalPreference } from "@/features/auth/profile";
import { SignOut } from "@/features/auth/account-form";
import { ChangePassword, DeleteAccount } from "@/features/auth/account-security";
import { RecoveryCodes } from "@/features/auth/recovery-codes";
import { getRecoveryCodes } from "@/server/account/recovery-codes";
import { requirePlatformUser } from "@/server/auth/platform-session";
export const metadata = { title: "Configurações · GuessWord" };

export default async function SettingsPage() {
  const user = await requirePlatformUser();
  const { remaining, createdAt } = await getRecoveryCodes(user.id);
  const created = createdAt?.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" }) ?? null;
  return <>
    <h1>Configurações</h1>
    <p>Personalize seu perfil e sua rotina de estudo.</p>
    <div className="gw-settings">
      <section className="gw-panel">
        <h2>Perfil</h2>
        <p>{user.email}</p>
        {user.emailVerified ? <p role="status">E-mail confirmado.</p> : mailReady && <MailForm mode="verify" />}
        <EditName name={user.name} />
      </section>
      <section className="gw-panel" id="meta">
        <h2>Meta diária</h2>
        <p>Cada exercício enviado conta uma vez, incluindo revisões. O dia começa à meia-noite em Brasília.</p>
        <GoalPreference key={user.id} initial={user.dailyGoal ?? 0} />
      </section>
    </div>
    <section className="gw-panel gw-panel-heading"><h2>Sessão atual</h2><SignOut /></section>
    <section className="gw-panel" id="dados">
      <h2>Seus dados</h2>
      <p>Baixe uma cópia do que guardamos sobre você ou traga o progresso da primeira versão.</p>
      <div className="gw-account-actions">
        <a className="gw-button gw-secondary" href="/api/account/export" download>Baixar meus dados</a>
        <Link className="gw-button gw-secondary" href="/importar">Importar progresso anterior</Link>
      </div>
    </section>
    <section className="gw-panel" id="senha">
      <h2>Alterar senha</h2>
      <p>Você continua conectado neste dispositivo. Os demais precisam entrar com a senha nova.</p>
      <ChangePassword email={user.email} />
    </section>
    <section className="gw-panel" id="codigos">
      <h2>Códigos de recuperação</h2>
      <p>Se você esquecer a senha, um destes códigos permite criar outra. Cada um funciona uma única vez. Guarde-os fora deste aparelho, como em um gerenciador de senhas ou no papel.</p>
      <RecoveryCodes email={user.email} remaining={remaining} created={created} />
    </section>
    <section className="gw-panel" id="excluir">
      <h2>Excluir conta</h2>
      <p>Apaga de forma permanente os seus dados. O catálogo de palavras não é afetado.</p>
      <ul className="gw-account-data">
        <li>Perfil, meta diária e acesso à conta</li>
        <li>Progresso, histórico de estudo e revisões</li>
        <li>Favoritos e listas pessoais</li>
      </ul>
      <DeleteAccount email={user.email} />
    </section>
    <LegalLinks />
  </>;
}
