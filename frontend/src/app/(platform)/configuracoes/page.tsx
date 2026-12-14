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
        <EditName name={user.name} />
      </section>
      <section className="gw-panel" id="meta">
        <h2>Meta diária</h2>
        <p>Cada exercício enviado conta uma vez, incluindo revisões. O dia começa à meia-noite em Brasília.</p>
        <GoalPreference userId={user.id} />
        <p>Preferência salva automaticamente para esta conta neste navegador. A meta não altera seu nível.</p>
      </section>
    </div>
    <section className="gw-panel gw-panel-heading"><h2>Sessão atual</h2><SignOut /></section>
  </>;
}
