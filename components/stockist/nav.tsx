"use client";

import Link from "next/link";
import {usePathname} from "next/navigation";
import {useEffect, useRef} from "react";
import {ArrowLeft, FileText, FolderOpen, LayoutDashboard, PackageCheck, ReceiptText, ShoppingBag, Store} from "lucide-react";
import {to} from "./ui";

const items = [
  {href: "/stockist", label: "Overview", icon: LayoutDashboard},
  {href: "/stockist/sales", label: "Sales", icon: ReceiptText},
  {href: "/stockist/bills", label: "Payments", icon: FileText},
  {href: "/stockist/deliveries", label: "Deliveries", icon: PackageCheck},
  {href: "/stockist/locations", label: "Stockists", icon: Store},
  {href: "/stockist/products", label: "Products", icon: ShoppingBag},
  {href: "/stockist/documents", label: "Documents", icon: FolderOpen}
];

// A column on a laptop; one row to swipe along on a phone, so the page itself starts near the top.
export function StockistNav() {
  const pathname = usePathname() ?? "";
  const row = useRef<HTMLElement>(null);
  useEffect(() => {
    const bar = row.current;
    const active = bar?.querySelector<HTMLElement>("[aria-current]");
    if (bar && active) bar.scrollTo({left: active.offsetLeft - 16});
  }, [pathname]);
  return (
    <aside className="w-full shrink-0 rounded-xl border border-[#d4c5ab] bg-[#fffaf1] p-2 lg:sticky lg:top-[calc(var(--header-height)+1.5rem)] lg:w-56 lg:self-start lg:p-4 print:hidden">
      <p className="hidden px-3 pb-3 text-[11px] font-semibold uppercase tracking-[0.2em] text-forest-700 lg:block">Stockist portal</p>
      <nav ref={row} aria-label="Stockist portal" className="relative flex gap-1 overflow-x-auto lg:flex-col lg:gap-0.5">
        {items.map(({href, label, icon: Icon}) => {
          const active = href === "/stockist" ? pathname === href : pathname.startsWith(href) || (href === "/stockist/deliveries" && pathname.startsWith("/stockist/returns"));
          return (
            <Link
              key={href}
              href={to(href)}
              aria-current={active ? "page" : undefined}
              className={`flex shrink-0 items-center gap-2.5 whitespace-nowrap rounded-xl px-3 py-2.5 text-[13.5px] font-medium ${active ? "glass-chosen text-forest-900" : "text-forest-700 hover:bg-[rgba(140,124,84,0.12)]"}`}
            >
              <Icon className="h-4 w-4 shrink-0" /> {label}
            </Link>
          );
        })}
        <span aria-hidden className="mx-3 my-2 hidden border-t border-[#e7ddc6] lg:block" />
        <Link href={to("/mimin")} prefetch={false} className="flex shrink-0 items-center gap-2.5 whitespace-nowrap rounded-xl px-3 py-2.5 text-[13.5px] font-medium text-forest-600 hover:bg-[#eee7d8]">
          <ArrowLeft className="h-4 w-4 shrink-0" /> Admin
        </Link>
      </nav>
    </aside>
  );
}
