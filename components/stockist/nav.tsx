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
    <aside className="admin-side max-lg:p-1.5 print:hidden">
      <p className="hidden px-3 pb-3 font-display text-xl text-forest-900 lg:block">Stockist portal</p>
      <nav ref={row} aria-label="Stockist portal" className="relative flex gap-1 overflow-x-auto lg:flex-col lg:gap-0.5">
        {items.map(({href, label, icon: Icon}) => {
          const active = href === "/stockist" ? pathname === href : pathname.startsWith(href) || (href === "/stockist/deliveries" && pathname.startsWith("/stockist/returns"));
          return (
            <Link
              key={href}
              href={to(href)}
              aria-current={active ? "page" : undefined}
              className={`admin-link whitespace-nowrap max-lg:w-auto max-lg:shrink-0 ${active ? "glass-chosen" : ""}`}
            >
              <Icon aria-hidden /> {label}
            </Link>
          );
        })}
        <span aria-hidden className="mx-3 my-2 hidden border-t border-[#e7ddc6] lg:block" />
        <Link href={to("/mimin")} prefetch={false} className="admin-link whitespace-nowrap max-lg:w-auto max-lg:shrink-0">
          <ArrowLeft aria-hidden /> Admin
        </Link>
      </nav>
    </aside>
  );
}
