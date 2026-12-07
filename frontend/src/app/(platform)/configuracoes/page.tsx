import { SignOut } from "@/features/auth/account-form";
import { requirePlatformUser } from "@/server/auth/platform-session";
export default async function SettingsPage() {
  const user = await requirePlatformUser();
  return <><h1>Configurações</h1><p>Consulte os dados da sua conta.</p><section className="gw-panel"><h2>Conta</h2>
    <dl className="gw-list"><div className="gw-row"><dt>Nome</dt><dd>{user.name}</dd></div><div className="gw-row"><dt>E-mail</dt><dd>{user.email}</dd></div></dl>
    <SignOut /></section></>;
}
