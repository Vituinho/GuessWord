import { AccountForm } from "@/features/auth/account-form";
export const metadata = { title: "Entrar · GuessWord" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ conta?: string }> }) {
  const deleted = (await searchParams).conta === "excluida";
  return <AccountForm notice={deleted ? "Sua conta e seus dados foram excluídos." : undefined} />;
}
