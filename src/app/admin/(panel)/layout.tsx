import Link from "next/link";
import type { ReactNode } from "react";
import { logoutAdmin } from "@/app/admin/login/actions";
import { Icon } from "@/components/Icon";
import { AdminBrand } from "@/components/AdminBrand";
import { SidebarNav } from "./_SidebarNav";
import { MobileNav } from "./_MobileNav";

export default function AdminLayout({ children }: { children: ReactNode }) {
  const logout = (
    <form action={logoutAdmin}>
      <button className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-800 px-3 py-2 text-sm text-slate-400 hover:border-red-500/50 hover:text-red-300 hover:bg-red-500/5 transition">
        <Icon name="logout" size={15} /> Sair
      </button>
    </form>
  );

  return (
    <div className="min-h-full grid grid-cols-1 md:grid-cols-[240px_minmax(0,1fr)]">
      <MobileNav
        brand={
          <Link href="/admin" className="flex items-center gap-2">
            <AdminBrand logoHeight="h-8" />
          </Link>
        }
        footer={logout}
      />
      <aside className="hidden flex-col border-r border-slate-800/80 bg-slate-950/80 backdrop-blur px-4 py-6 md:flex">
        <Link href="/admin" className="flex flex-col items-center gap-2 px-2 mb-8 pt-2">
          <AdminBrand />
        </Link>

        <p className="px-3 mb-2 text-[10px] font-semibold uppercase tracking-widest text-slate-600">
          Gerência
        </p>
        <SidebarNav />

        <div className="mt-auto pt-6">{logout}</div>
      </aside>
      <main className="min-w-0">{children}</main>
    </div>
  );
}
