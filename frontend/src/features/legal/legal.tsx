import legal from "@/config/legal.json";

// Values that only the person responsible for the site can provide. While one is missing, the page
// shows it as pending and the production build is refused (scripts/deploy-target.mjs).
const pending = {
  controller: "nome completo ou razão social do responsável",
  contactEmail: "e-mail para dúvidas e pedidos",
  minimumAge: "idade mínima para usar o serviço",
  jurisdiction: "cidade e estado do foro",
  effectiveDate: "data de início da vigência",
};
type Field = keyof typeof pending;

export function Legal({ field }: { field: Field }) {
  const value: string | null = legal[field];
  if (!value) return <mark className="gw-pending">[a confirmar: {pending[field]}]</mark>;
  return field === "contactEmail" ? <a className="gw-text-link" href={`mailto:${value}`}>{value}</a> : value;
}
