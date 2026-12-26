import Link from "next/link";
import { Legal } from "@/features/legal/legal";

export const metadata = { title: "Contato · GuessWord" };

export default function ContactPage() {
  return <>
    <h1>Contato</h1>
    <p>Responsável pelo GuessWord: <Legal field="controller" />.</p>
    <p>Dúvidas, problemas e pedidos sobre seus dados pessoais: <Legal field="contactEmail" />.</p>
    <p>Ao escrever sobre a sua conta, use o e-mail cadastrado e nunca envie sua senha nem seus códigos de recuperação.</p>
    <h2>Respostas rápidas</h2>
    <ul>
      <li><Link className="gw-text-link" href="/recuperar">Esqueci minha senha</Link></li>
      <li><Link className="gw-text-link" href="/excluir-conta">Quero excluir minha conta</Link></li>
      <li><Link className="gw-text-link" href="/privacidade">Quais dados são guardados</Link></li>
    </ul>
  </>;
}
