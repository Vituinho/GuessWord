"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { Icon, type PlatformIcon } from "./platform-icons";

const links: { href: string; text: string; icon: PlatformIcon }[] = [
  { href: "/", text: "Início", icon: "home" },
  { href: "/vocabulario", text: "Vocabulário", icon: "book" },
  { href: "/aprender", text: "Aprender", icon: "learn" },
  { href: "/revisoes", text: "Revisões", icon: "review" },
  { href: "/listas", text: "Listas", icon: "list" },
  { href: "/progresso", text: "Meu progresso", icon: "chart" },
  { href: "/configuracoes", text: "Configurações", icon: "settings" },
];

export function PlatformNav({ mobile = false }: { mobile?: boolean }) {
  const path = usePathname();
  const menu = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    if (!mobile) return;
    function dismiss(event: Event) {
      if (menu.current?.open && event.target instanceof Node && !menu.current.contains(event.target)) {
        menu.current.open = false;
      }
    }
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("focusin", dismiss);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("focusin", dismiss);
    };
  }, [mobile]);
  const nav = <nav aria-label={mobile ? "Navegação móvel" : "Navegação principal"} className="gw-nav">
    {links.map(({ href, text, icon }) => <Link key={href} href={href} aria-current={path === href ? "page" : undefined} onClick={() => { if (menu.current) menu.current.open = false; }}><Icon name={icon} />{text}</Link>)}
  </nav>;
  return mobile ? <details ref={menu} className="gw-mobile-menu" onKeyDown={event => {
    if (event.key === "Escape" && menu.current?.open) {
      menu.current.open = false;
      menu.current.querySelector("summary")?.focus();
    }
  }}><summary aria-label="Abrir navegação"><Icon name="menu" /></summary>{nav}</details> : nav;
}

export function SectionName() {
  const path = usePathname();
  return <span>{links.find(item => item.href === path)?.text ?? "Área de estudo"}</span>;
}
