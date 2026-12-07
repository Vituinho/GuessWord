import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "GuessWord",
  description: "Uma rotina de vocabulário para aprender inglês e acompanhar seu progresso.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="pt-BR">
      <body>{children}</body>
    </html>
  );
}

