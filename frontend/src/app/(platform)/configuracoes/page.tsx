import { MailForm } from "@/features/auth/mail-form";
import { mailReady } from "@/server/mail";
import { EditName, GoalPreference } from "@/features/auth/profile";
import { SignOut } from "@/features/auth/account-form";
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
        {user.emailVerified ? <p role="status">E-mail confirmado.</p> : <MailForm mode="verify" email={user.email} ready={mailReady} />}
        <EditName name={user.name} />
      </section>
      <section className="gw-panel" id="meta">
        <h2>Meta diária</h2>
        <p>Cada exercício enviado conta uma vez, incluindo revisões. O dia começa à meia-noite em Brasília.</p>
        <GoalPreference key={user.dailyGoal} initial={user.dailyGoal ?? 0} />
      </section>
    </div>
    <section className="gw-panel gw-panel-heading"><h2>Sessão atual</h2><SignOut /></section>
  </>;
}
