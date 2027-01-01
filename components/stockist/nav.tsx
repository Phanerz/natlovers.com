"use client";

import Link from "next/link";
import {usePathname} from "next/navigation";
import {PhoneBar, usePhoneMenu} from "@/components/admin/phone-bar";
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

// A column on a laptop. On a phone the first four pages sit in the bar at the bottom, and More opens the rest.
export function StockistNav() {
  const pathname = usePathname() ?? "";
  const {open, setOpen} = usePhoneMenu(pathname);
  const isActive = (href: string) =>
    href === "/stockist" ? pathname === href : pathname.startsWith(href) || (href === "/stockist/deliveries" && pathname.startsWith("/stockist/returns"));
  return (
    <>
      <aside id="admin-menu" className={`admin-side print:hidden ${open ? "is-open" : ""}`}>
        <p className="px-3 pb-3 font-display text-xl text-forest-900">Stockist portal</p>
        <nav aria-label="Stockist portal" className="flex flex-col gap-0.5">
          {items.map(({href, label, icon: Icon}) => (
            <Link key={href} href={to(href)} onClick={() => setOpen(false)} aria-current={isActive(href) ? "page" : undefined} className={`admin-link ${isActive(href) ? "glass-chosen" : ""}`}>
              <Icon aria-hidden /> {label}
            </Link>
          ))}
          <span aria-hidden className="mx-3 my-2 border-t border-[#e7ddc6]" />
          <Link href={to("/mimin")} prefetch={false} className="admin-link">
            <ArrowLeft aria-hidden /> Admin
          </Link>
        </nav>
      </aside>
      <PhoneBar label="Main pages" open={open} setOpen={setOpen} tabs={items.slice(0, 4).map((item) => ({...item, active: isActive(item.href)}))} />
    </>
  );
}
