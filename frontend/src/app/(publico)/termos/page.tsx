import Link from "next/link";
import { Legal } from "@/features/legal/legal";

export const metadata = { title: "Termos de uso · GuessWord" };

export default function TermsPage() {
  return <>
    <h1>Termos de uso</h1>
    <p>Em vigor a partir de <Legal field="effectiveDate" />.</p>

    <h2>1. O serviço</h2>
    <p>O GuessWord é uma plataforma de estudo de vocabulário em inglês. Ela oferece exercícios, revisões, listas de palavras e acompanhamento do progresso. O uso é gratuito. O responsável pelo serviço é <Legal field="controller" />.</p>

    <h2>2. Sua conta</h2>
    <ul>
      <li>Para usar o serviço você precisa ter pelo menos <Legal field="minimumAge" />.</li>
      <li>Informe um e-mail seu. Ele identifica a conta.</li>
      <li>Gere e guarde os códigos de recuperação em <strong>Configurações</strong>. Sem a senha e sem um código, o acesso à conta pode ser perdido.</li>
      <li>Mantenha a senha e os códigos em segredo. As ações feitas com eles são tratadas como suas.</li>
      <li>Você pode <Link className="gw-text-link" href="/excluir-conta">excluir a conta</Link> a qualquer momento.</li>
    </ul>

    <h2>3. Uso adequado</h2>
    <p>Não é permitido tentar acessar dados de outras pessoas, contornar as proteções do serviço, sobrecarregá-lo com acessos automáticos nem usá-lo para fins ilegais. Contas usadas dessa forma podem ser bloqueadas ou removidas.</p>

    <h2>4. Conteúdo didático</h2>
    <p>As definições, traduções e classificações de nível servem de apoio ao estudo e podem conter erros. Parte dos níveis é uma estimativa. O nível mostrado no GuessWord não é um certificado e não substitui um exame oficial.</p>

    <h2>5. Disponibilidade</h2>
    <p>O serviço pode ficar indisponível, mudar ou ser encerrado. Você pode baixar uma cópia dos seus dados em <strong>Configurações</strong> sempre que quiser.</p>

    <h2>6. Seus dados</h2>
    <p>A <Link className="gw-text-link" href="/privacidade">política de privacidade</Link> explica quais dados são tratados e como exercer seus direitos.</p>

    <h2>7. Mudanças e lei aplicável</h2>
    <p>Se estes termos mudarem, a nova versão será publicada nesta página com a data de início. Aplica-se a lei brasileira. O foro é <Legal field="jurisdiction" />, sem prejuízo do direito do consumidor de usar o foro do seu domicílio.</p>

    <h2>8. Contato</h2>
    <p>Dúvidas sobre estes termos: <Legal field="contactEmail" />.</p>
  </>;
}
