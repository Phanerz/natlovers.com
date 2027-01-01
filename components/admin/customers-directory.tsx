"use client";

import Image from "next/image";
import type {Route} from "next";
import {useRouter} from "next/navigation";
import {useMemo, useState} from "react";
import {Mail, MessageCircle, Search} from "lucide-react";
import {toWhatsAppLink} from "@/lib/contact";
import type {CustomerListRow} from "@/lib/customers";
import {DEFAULT_PAGE_SIZE, PaginationBar, type PageSize} from "./pagination-bar";

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-GB", {day: "numeric", month: "short", year: "numeric"});
}

function Avatar({name, email, image}: {name: string | null; email: string | null; image: string | null}) {
  return (
    <div className="relative h-9 w-9 shrink-0 overflow-hidden rounded-full bg-[#eee4cd]">
      {image ? (
        <Image src={image} alt="" fill className="object-cover" />
      ) : (
        <span className="flex h-full w-full items-center justify-center text-xs font-semibold uppercase text-forest-700">
          {(name ?? email ?? "?").charAt(0)}
        </span>
      )}
    </div>
  );
}

export function CustomersDirectory({customers}: {customers: CustomerListRow[]}) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<PageSize>(DEFAULT_PAGE_SIZE);

  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (!term) {
      return customers;
    }
    return customers.filter(
      (customer) => [customer.name, customer.email, customer.phone, customer.city, customer.country].some((text) => text?.toLowerCase().includes(term))
    );
  }, [customers, query]);
  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(page, totalPages);

  return (
    <div className="card space-y-5 p-6 sm:p-8">
      <div>
        <div className="relative max-w-sm">
          <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-forest-500" />
          <input
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setPage(1);
            }}
            aria-label="Search customers"
            placeholder="Search by name, phone, email or place"
            className="w-full rounded-full border border-[#d4c5ab] bg-[#fffdf9] py-2.5 pl-11 pr-4 text-sm text-forest-900 outline-none focus:border-forest-400"
          />
        </div>
      </div>

      {filtered.length ? (
        <div className="overflow-x-auto">
          <table className="stack-table w-full min-w-[760px] border-collapse text-sm">
            <thead>
              <tr className="text-left text-[0.8125rem] font-medium text-forest-600">
                <th className="pb-3 pr-3">Customer</th>
                <th className="pb-3 pr-3">Contact</th>
                <th className="pb-3 pr-3">First purchase</th>
                <th className="pb-3 pr-3">Purchases</th>
                <th className="pb-3 pr-3">Location</th>
              </tr>
            </thead>
            <tbody>
              {filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize).map((customer) => (
                <tr
                  key={customer.id}
                  // Someone without an account has no page of their own, so their sales are shown.
                  onClick={() => router.push((customer.hasAccount ? `/mimin/customers/${customer.id}` : `/mimin/sales?q=${encodeURIComponent((customer.phone ?? customer.name ?? "").replace(/^\+/, ""))}`) as Route)}
                  className="cursor-pointer border-t border-[#e7ddc6] transition-colors duration-150 hover:bg-[#f6efdd]"
                >
                  <td data-stack="lead" className="py-3 pr-3">
                    <div className="flex items-center gap-3">
                      <Avatar name={customer.name} email={customer.email} image={customer.image} />
                      <span className="min-w-0">
                        <span className="block font-semibold text-forest-900">{customer.name ?? "-"}</span>
                        {customer.isAdmin || !customer.hasAccount ? <span className="block text-xs text-forest-500">{customer.isAdmin ? "Admin" : "Direct buyer, no account"}</span> : null}
                      </span>
                    </div>
                  </td>
                  <td data-label="Contact" className="py-3 pr-3">
                    <div className="flex items-center gap-3">
                      {customer.phone ? (
                        <a
                          href={toWhatsAppLink(customer.phone)}
                          target="_blank"
                          rel="noreferrer"
                          onClick={(event) => event.stopPropagation()}
                          aria-label={`WhatsApp ${customer.phone}`}
                          className="flex h-8 w-8 max-lg:h-11 max-lg:w-11 items-center justify-center rounded-full text-forest-600 transition-colors duration-150 hover:bg-[#dcead0] hover:text-[#2f5b2b]"
                        >
                          <MessageCircle className="h-4 w-4" />
                        </a>
                      ) : (
                        <span title="No WhatsApp number yet" aria-label="No WhatsApp number yet" role="img" className="flex h-8 w-8 items-center justify-center text-forest-600 opacity-30">
                          <MessageCircle className="h-4 w-4" />
                        </span>
                      )}
                      {customer.email ? (
                        <a
                          href={`mailto:${customer.email}`}
                          onClick={(event) => event.stopPropagation()}
                          aria-label={`Email ${customer.email}`}
                          className="flex h-8 w-8 max-lg:h-11 max-lg:w-11 items-center justify-center rounded-full text-forest-600 transition-colors duration-150 hover:bg-[#dbe6f2] hover:text-[#2a4a70]"
                        >
                          <Mail className="h-4 w-4" />
                        </a>
                      ) : null}
                    </div>
                  </td>
                  <td data-label="First purchase" className="py-3 pr-3 whitespace-nowrap text-forest-700">
                    {customer.firstPurchaseOn ? formatDate(customer.firstPurchaseOn) : <span className="text-forest-500">-</span>}
                  </td>
                  <td data-label="Purchases" className="py-3 pr-3 whitespace-nowrap text-forest-700">
                    {customer.purchases}
                  </td>
                  <td data-label="Location" className="py-3 pr-3 text-forest-700">
                    {[customer.city, customer.country].filter(Boolean).join(", ") || <span className="text-forest-500">-</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <PaginationBar
            page={currentPage}
            totalPages={totalPages}
            totalItems={filtered.length}
            pageSize={pageSize}
            onPageChange={setPage}
            onPageSizeChange={(size) => {
              setPageSize(size);
              setPage(1);
            }}
          />
        </div>
      ) : customers.length ? (
        <p className="py-10 text-center text-sm text-forest-600">No customers match &quot;{query}&quot;.</p>
      ) : (
        <p className="py-10 text-center text-sm text-forest-600">No customers yet.</p>
      )}
    </div>
  );
}
