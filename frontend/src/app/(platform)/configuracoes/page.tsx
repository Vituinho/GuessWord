import { MailForm } from "@/features/auth/mail-form";
import { mailReady } from "@/server/mail";
import { EditName, GoalPreference } from "@/features/auth/profile";
import { SignOut } from "@/features/auth/account-form";
import { ChangePassword, DeleteAccount } from "@/features/auth/account-security";
import { requirePlatformUser } from "@/server/auth/platform-session";
export const metadata = { title: "Configurações · GuessWord" };

export default async function SettingsPage() {
  const user = await requirePlatformUser();
  return <>
    <h1>Configurações</h1>
    <p>Personalize seu perfil e sua rotina de estudo.</p>
    <div className="gw-settings">
      <section className="gw-panel">
        <h2>Perfil</h2>
        <p>{user.email}</p>
        {user.emailVerified ? <p role="status">E-mail confirmado.</p> : mailReady && <MailForm mode="verify" email={user.email} />}
        <EditName name={user.name} />
      </section>
      <section className="gw-panel" id="meta">
        <h2>Meta diária</h2>
        <p>Cada exercício enviado conta uma vez, incluindo revisões. O dia começa à meia-noite em Brasília.</p>
        <GoalPreference key={user.id} initial={user.dailyGoal ?? 0} />
      </section>
    </div>
    <section className="gw-panel gw-panel-heading"><h2>Sessão atual</h2><SignOut /></section>
    <section className="gw-panel" id="senha">
      <h2>Alterar senha</h2>
      <p>Você continua conectado neste dispositivo. Os demais precisam entrar com a senha nova.</p>
      <ChangePassword email={user.email} />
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
  </>;
}
