import Link from "next/link";
import { Legal } from "@/features/legal/legal";

export const metadata = { title: "Excluir conta · GuessWord" };

export default function DeletionPage() {
  return <>
    <h1>Como excluir sua conta</h1>
    <p>Você mesmo pode excluir a conta, sem precisar fazer um pedido.</p>
    <ol>
      <li>Entre na sua conta e abra <Link className="gw-text-link" href="/configuracoes#excluir">Configurações → Excluir conta</Link>.</li>
      <li>Se quiser guardar seu progresso, use antes a opção <strong>Baixar meus dados</strong>.</li>
      <li>Informe sua senha, escreva EXCLUIR e confirme.</li>
    </ol>
    <h2>O que é apagado</h2>
    <p>Nome, e-mail, senha, códigos de recuperação, sessões, respostas, progresso, revisões, metas, favoritos e listas são apagados na hora e não podem ser recuperados. Contadores de tentativas ligados ao endereço IP, registros da hospedagem e cópias de segurança seguem os prazos da <Link className="gw-text-link" href="/privacidade">política de privacidade</Link>.</p>
    <h2>Não consegue entrar?</h2>
    <p><Link className="gw-text-link" href="/recuperar">Recupere a senha</Link> ou escreva para <Legal field="contactEmail" /> a partir do e-mail da conta.</p>
    <h2>Contas da primeira versão</h2>
    <p>As contas da primeira versão do GuessWord não foram trazidas para esta. O progresso que ficou no seu navegador pode ser apagado limpando os dados deste site no próprio navegador.</p>
  </>;
}
