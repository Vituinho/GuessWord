import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";

export function Button({ className = "", variant = "primary", ...props }: ComponentProps<"button"> & { variant?: "primary" | "secondary" | "danger" }) {
  return <button className={`gw-button gw-${variant} ${className}`} {...props} />;
}
export function ButtonLink({ children, href, secondary = false }: { children: ReactNode; href: string; secondary?: boolean }) {
  return <Link className={`gw-button ${secondary ? "gw-secondary" : "gw-primary"}`} href={href}>{children}</Link>;
}
export function Field({ label, id, ...props }: ComponentProps<"input"> & { id: string; label: string }) {
  return <label className="gw-field" htmlFor={id}><span>{label}</span><input className="gw-input" id={id} {...props} /></label>;
}
export function SelectField({ label, children, ...props }: ComponentProps<"select"> & { label: string }) {
  return <label className="gw-field"><span>{label}</span><select className="gw-input" {...props}>{children}</select></label>;
}
export function Badge({ children }: { children: ReactNode }) {
  return <span className="gw-badge">{children}</span>;
}
export function ProgressBar({ value, label }: { value: number; label: string }) {
  return <progress className="gw-progress" aria-label={label} max={100} value={value} />;
}
export function Notice({ tone, children }: { tone: "error" | "success"; children: ReactNode }) {
  return <p className={`gw-notice gw-${tone}`} role={tone === "error" ? "alert" : "status"}>{children}</p>;
}
export function EmptyState({ title, children }: { title: string; children: ReactNode }) {
  return <div className="gw-empty"><strong>{title}</strong><p>{children}</p></div>;
}
export function Skeleton() {
  return <div className="gw-skeleton" role="status" aria-label="Carregando conteúdo"><span /><span /><span /></div>;
}
export function Table({ headers, children }: { headers: string[]; children: ReactNode }) {
  return <div className="gw-table-scroll"><table className="gw-table"><thead><tr>{headers.map(h => <th key={h} scope="col">{h}</th>)}</tr></thead><tbody>{children}</tbody></table></div>;
}
export function Pagination({ previous, next }: { previous?: string; next?: string }) {
  if (!previous && !next) return null;
  return <nav className="gw-pagination" aria-label="Paginação">{previous && <ButtonLink secondary href={previous}>Anterior</ButtonLink>}{next && <ButtonLink secondary href={next}>Próxima</ButtonLink>}</nav>;
}
