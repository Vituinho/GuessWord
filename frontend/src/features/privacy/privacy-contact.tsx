type Contact = { controller: string; email: string };

// PENDING DECISION: who answers for the data, and the address people can write to. LGPD art. 9 (III, IV)
// and Resolução CD/ANPD 2/2022 art. 11 ask for both. Only real values chosen by the owner go here.
// While it is null the policy shows nothing about it, and no build depends on it. See docs/operacao.md.
export const privacyContact: Contact | null = null;

export function PrivacyContact({ contact }: { contact: Contact | null }) {
  if (!contact) return null;
  return <>
    <h2>Responsável e contato</h2>
    <p>O responsável pelos dados (controlador) é {contact.controller}. Para dúvidas e pedidos sobre seus dados, escreva para <a className="gw-text-link" href={`mailto:${contact.email}`}>{contact.email}</a>. Nunca envie sua senha nem seus códigos de recuperação.</p>
  </>;
}
