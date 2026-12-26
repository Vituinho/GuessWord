import { LegacyImport } from "@/features/legacy/legacy-import";
import { requirePlatformUser } from "@/server/auth/platform-session";

export const metadata = { title: "Importar progresso · GuessWord" };

export default async function ImportPage() {
  const user = await requirePlatformUser();
  return <>
    <h1>Importar progresso anterior</h1>
    <p>Traga para a conta {user.email} o que você estudou na primeira versão do GuessWord.</p>
    <LegacyImport key={user.id} />
    <section className="gw-panel">
      <h2>O que muda na sua conta</h2>
      <ul className="gw-account-data">
        <li>Entram os acertos, os erros, a sequência e a data de revisão de cada palavra.</li>
        <li>O que você já respondeu nesta versão é mantido e somado. Repetir a importação não duplica nada.</li>
        <li>A primeira versão guardava só os totais e as últimas 24 respostas. Por isso os gráficos e o histórico por dia começam nesta versão.</li>
        <li>XP, posição no ranking e as últimas respostas não têm lugar nesta versão. Eles continuam no arquivo que você pode baixar.</li>
        <li>Os dados originais não são apagados deste navegador.</li>
      </ul>
    </section>
  </>;
}
