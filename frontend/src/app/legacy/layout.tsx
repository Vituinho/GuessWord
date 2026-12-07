import { LocalModeProvider } from "@/store/LocalModeContext";
import "./legacy.css";

export default function LegacyLayout({ children }: { children: React.ReactNode }) {
  return <div className="legacy-app"><LocalModeProvider>{children}</LocalModeProvider></div>;
}
