import { notFound } from "next/navigation";
import { LocalModeProvider } from "@/store/LocalModeContext";
import "./legacy.css";

export default function LegacyLayout({ children }: { children: React.ReactNode }) {
  // The V1 screen sends credentials to the old backend, so builds only serve it on request.
  if (process.env.NODE_ENV === "production" && process.env.GUESSWORD_ENABLE_LEGACY !== "1") notFound();
  return <div className="legacy-app"><LocalModeProvider>{children}</LocalModeProvider></div>;
}
