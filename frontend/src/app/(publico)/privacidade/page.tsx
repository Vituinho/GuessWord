import Link from "next/link";
import { Table } from "@/components/ui/primitives";
import { Legal } from "@/features/legal/legal";
import { mailReady } from "@/server/mail";

export const metadata = { title: "Política de privacidade · GuessWord" };

export default function PrivacyPage() {
  return <>
    <h1>Política de privacidade</h1>
    <p>Em vigor a partir de <Legal field="effectiveDate" />. O responsável pelos dados (controlador) é <Legal field="controller" />. Contato: <Legal field="contactEmail" />.</p>

    <h2>Quais dados tratamos e por quê</h2>
    <Table headers={["Dado", "Para que serve", "Base legal (LGPD, art. 7º)"]}>
      <tr><th scope="row">Nome e e-mail</th><td>Identificar sua conta e permitir a entrada</td><td>Execução do serviço que você pediu</td></tr>
      <tr><th scope="row">Senha</th><td>Proteger a conta. Guardamos apenas um código derivado dela, que não permite lê-la</td><td>Execução do serviço</td></tr>
      <tr><th scope="row">Respostas, progresso, revisões, metas, favoritos e listas</th><td>Montar os exercícios e mostrar sua evolução</td><td>Execução do serviço</td></tr>
      <tr><th scope="row">Endereço IP e identificação do navegador em cada sessão</th><td>Manter você conectado e proteger a conta</td><td>Legítimo interesse em segurança</td></tr>
      <tr><th scope="row">Endereço IP e número de tentativas</th><td>Limitar abusos, como tentativas repetidas de senha</td><td>Legítimo interesse em segurança</td></tr>
      <tr><th scope="row">Códigos de recuperação</th><td>Permitir uma nova senha se você esquecer a atual. Guardamos apenas um código derivado de cada um</td><td>Execução do serviço</td></tr>
      {mailReady && <tr><th scope="row">E-mail digitado ao recuperar a senha</th><td>Enviar o link de recuperação</td><td>Execução do serviço</td></tr>}
    </Table>
    <p>Não vendemos dados, não exibimos anúncios e não usamos ferramentas de rastreamento ou de análise de audiência. O campo de resposta dos exercícios é guardado como você o digitou: não escreva nele informações pessoais.</p>

    <h2>Cookies e armazenamento no navegador</h2>
    <ul>
      <li>Um cookie de sessão, necessário para manter você conectado. Ele vale 7 dias e é renovado com o uso.</li>
      <li>Se você usou a primeira versão, o progresso dela continua guardado no seu navegador. Esta versão só o lê para oferecer a importação, e nada é enviado sem a sua ação.</li>
      <li>Um registro local informa que a importação já foi oferecida.</li>
    </ul>
    <p>Não há cookies de publicidade. Por isso não pedimos consentimento para cookies.</p>

    <h2>Com quem os dados são compartilhados</h2>
    <p>Usamos empresas que processam dados em nosso nome:</p>
    <ul>
      <li><strong>Vercel</strong>: hospedagem do site e registros técnicos de acesso. O servidor da aplicação roda em São Paulo.</li>
      <li><strong>Neon</strong>: banco de dados, armazenado em São Paulo.</li>
      {mailReady && <li><strong>Resend</strong>: envio de e-mails de recuperação de senha e de confirmação.</li>}
    </ul>
    <p>Essas empresas têm sede nos Estados Unidos e podem tratar parte dos dados fora do Brasil. A pronúncia das palavras usa a voz do seu navegador, que pode depender do fabricante dele. Links para outros sites, como o EF SET, seguem as políticas desses sites.</p>

    <h2>Por quanto tempo guardamos</h2>
    <ul>
      <li>Dados da conta e do estudo: até você excluir a conta.</li>
      <li>Sessões: 7 dias sem uso. As vencidas são apagadas em uma limpeza periódica.</li>
      <li>Limites de tentativas, com endereço IP: cerca de 1 dia.</li>
      <li>Códigos de recuperação: até serem usados, substituídos ou até a exclusão da conta.</li>
      {mailReady && <li>Pedidos de recuperação de senha por e-mail: apagados após o envio. Os que falham são apagados em cerca de 7 dias.</li>}
      <li>Registros técnicos da hospedagem e cópias de segurança: pelo prazo de cada serviço. Uma cópia de segurança pode conter dados de contas excluídas até ser substituída.</li>
    </ul>

    <h2>Seus direitos</h2>
    <p>A LGPD garante, entre outros, o direito de confirmar o tratamento, acessar, corrigir, levar para outro serviço e eliminar seus dados, além de pedir informações sobre o compartilhamento. Na sua conta você pode:</p>
    <ul>
      <li>corrigir o nome em <strong>Configurações</strong>;</li>
      <li>baixar uma cópia dos seus dados em <strong>Configurações → Seus dados</strong>;</li>
      <li><Link className="gw-text-link" href="/excluir-conta">excluir a conta e os dados</Link>.</li>
    </ul>
    <p>Para os demais pedidos, inclusive a correção do e-mail, escreva para <Legal field="contactEmail" />. Você também pode recorrer à Autoridade Nacional de Proteção de Dados (ANPD).</p>

    <h2>Crianças e adolescentes</h2>
    <p>A idade mínima para usar o serviço é <Legal field="minimumAge" />. Se você souber de uma conta criada por alguém abaixo dessa idade, avise pelo contato acima para que ela seja removida.</p>

    <h2>Segurança e mudanças</h2>
    <p>A conexão é criptografada, as senhas não são guardadas em texto e cada conta só acessa os próprios dados. Nenhum sistema é totalmente seguro: se houver um incidente que possa causar risco ou dano relevante, os titulares afetados e a ANPD serão comunicados, como a lei determina. Mudanças nesta política serão publicadas nesta página.</p>
  </>;
}
