import Link from "next/link";
import { Icon } from "./platform-icons";

export function PlatformBrand() {
  return <Link href="/" className="gw-brand" aria-label="GuessWord — Início"><span><Icon name="brand" size={21} /></span>GuessWord</Link>;
}
