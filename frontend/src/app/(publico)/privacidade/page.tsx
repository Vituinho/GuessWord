import Link from "next/link";
import { PrivacyContact, privacyContact } from "@/features/privacy/privacy-contact";
import { mailReady } from "@/server/mail";

export const metadata = { title: "Política de privacidade · GuessWord" };

// Every statement here describes what the code does. Change it together with the code.
export default function PrivacyPage() {
  return <>
    <h1>Política de privacidade</h1>
    <p>O GuessWord é um aplicativo gratuito para praticar vocabulário em inglês. Esta página explica quais dados ele guarda, para que servem e como apagá-los.</p>

    <h2>O que guardamos e para quê</h2>
    <ul>
      <li><strong>Conta:</strong> nome e e-mail, para identificar você e permitir a entrada. Da senha e dos códigos de recuperação, guardamos apenas um resultado embaralhado (hash), usado para conferir o que você digita.</li>
      <li><strong>Estudo:</strong> respostas, acertos e erros, palavras estudadas, nível, revisões, favoritos, listas e meta diária. Servem para montar os exercícios e mostrar sua evolução.</li>
      <li><strong>Acesso:</strong> endereço IP e identificação do navegador, registrados em cada sessão. O endereço IP também serve para limitar tentativas repetidas, como as de senha.</li>
    </ul>
    <p>As respostas dos exercícios são guardadas como você as digitou. Não escreva nelas informações pessoais.</p>
    <p>O GuessWord não tem anúncios nem ferramentas de análise de audiência.</p>

    <h2>Conta, sessão e progresso</h2>
    <ul>
      <li>Um cookie mantém você conectado. Ele é necessário para usar a conta.</li>
      <li>Seu progresso fica ligado à sua conta e não é mostrado a outros usuários.</li>
      <li>Trocar a senha desconecta os outros dispositivos. Recuperar a conta com um código desconecta todos.</li>
      <li>Se houver progresso da primeira versão neste navegador, ele só é enviado para a sua conta quando você confirma a importação. O navegador também anota que a importação já foi oferecida.</li>
    </ul>

    <h2>Serviços externos</h2>
    <ul>
      <li><strong>Vercel:</strong> hospeda o site e recebe os acessos a ele.</li>
      <li><strong>Neon:</strong> hospeda o banco de dados, onde ficam os dados listados acima.</li>
      {mailReady && <li><strong>Resend:</strong> entrega os e-mails de recuperação de senha e de confirmação.</li>}
    </ul>
    <p>A pronúncia das palavras usa a voz do seu navegador. Links para outros sites, como o EF SET, seguem as regras desses sites.</p>

    <h2>Como ver, corrigir e excluir seus dados</h2>
    <p>Em <Link className="gw-text-link" href="/configuracoes">Configurações</Link>, você pode corrigir seu nome, baixar uma cópia dos seus dados e excluir a conta.</p>
    <p>A exclusão pede a sua senha e apaga na hora a conta e os dados de estudo, sem volta. Fora da conta, podem continuar existindo registros de acesso com endereço IP e cópias de segurança do banco. Veja <Link className="gw-text-link" href="/excluir-conta">como excluir a conta</Link>.</p>

    <PrivacyContact contact={privacyContact} />
  </>;
}
