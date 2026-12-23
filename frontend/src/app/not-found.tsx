import Link from "next/link";
import { PlatformBrand } from "@/components/layout/platform-brand";

export const metadata = { title: "Página não encontrada · GuessWord" };

export default function NotFound() {
  return <main className="gw-auth-content gw-not-found">
    <PlatformBrand />
    <h1>Página não encontrada</h1>
    <p>O endereço pode ter mudado ou estar incompleto.</p>
    <Link className="gw-button gw-primary" href="/">Voltar ao início</Link>
  </main>;
}
