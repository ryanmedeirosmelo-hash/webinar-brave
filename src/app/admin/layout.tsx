import type { ReactNode } from "react";
import "./admin-refined.css";

/** Identidade visual das rotas administrativas, sem afetar páginas públicas. */
export default function AdminRootLayout({ children }: { children: ReactNode }) {
  return <div className="admin-refined">{children}</div>;
}
