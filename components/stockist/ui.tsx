import type {ReactNode} from "react";
import type {Route} from "next";
import Image from "next/image";
import Link from "next/link";
import {ChevronLeft, ChevronRight} from "lucide-react";
import {PAGE_SIZE} from "@/lib/stockist/shared";
import type {Params} from "@/lib/stockist/read";

// The plain pieces every portal page is built from. No state here, so they are drawn on the server.

export const quietButton =
  "inline-flex items-center justify-center gap-1.5 rounded-full border border-[#d4c5ab] px-4 py-2.5 text-sm font-semibold text-forest-700 hover:border-forest-400 disabled:cursor-not-allowed disabled:opacity-50";
export const mainButton = "glass-btn-primary inline-flex items-center justify-center gap-1.5 rounded-full px-5 py-2.5 text-sm font-semibold text-sand-50 disabled:cursor-not-allowed disabled:opacity-60";
export const fieldClass = "w-full rounded-lg border border-[#d4c5ab] bg-[#fffdf9] px-3.5 py-2.5 text-base text-forest-900 outline-none focus:border-forest-400";
const smallLabel = "text-[11px] font-semibold uppercase tracking-[0.14em] text-forest-500";

export const to = (href: string) => href as Route;

export function PageHead({title, intro, back, children}: {title: string; intro?: ReactNode; back?: {href: string; label: string}; children?: ReactNode}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        {back ? (
          <Link href={to(back.href)} className="inline-flex items-center gap-1 py-1.5 text-sm font-medium text-forest-600 hover:text-forest-900 print:hidden">
            <ChevronLeft className="h-4 w-4" /> {back.label}
          </Link>
        ) : null}
        <h1 className="break-words font-display text-3xl text-forest-900">{title}</h1>
        {intro ? <p className="mt-1 max-w-2xl text-sm text-forest-600">{intro}</p> : null}
      </div>
      {/* On a phone the buttons are two equal columns across the page, and an odd one fills its row. */}
      {children ? (
        <div className="flex flex-wrap items-center gap-2 max-sm:grid max-sm:w-full max-sm:grid-cols-2 max-sm:[&>*:last-child:nth-child(odd)]:col-span-2 max-sm:[&>span>button]:w-full max-sm:[&>div>label]:w-full print:hidden">{children}</div>
      ) : null}
    </div>
  );
}

export function Panel({title, action, children}: {title?: string; action?: ReactNode; children: ReactNode}) {
  return (
    <section className="card min-w-0 space-y-4 p-4 sm:p-6">
      {title ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-display text-xl text-forest-900">{title}</h2>
          {action}
        </div>
      ) : null}
      {children}
    </section>
  );
}

const tones = {
  green: "bg-[#dcead0] text-[#2f5b2b]",
  amber: "bg-[#f6ddc9] text-[#8a4a1f]",
  grey: "bg-[#eee4cd] text-forest-700",
  blue: "bg-[#dbe6f2] text-[#2a4a70]"
};
export function Pill({tone, children}: {tone: keyof typeof tones; children: ReactNode}) {
  return <span className={`inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${tones[tone]}`}>{children}</span>;
}
export const StatePill = ({status}: {status: string}) => <Pill tone={status === "validated" ? "green" : "amber"}>{status === "validated" ? "Received" : "On the way"}</Pill>;
export const DealPill = ({deal}: {deal: string}) => (deal === "beli_putus" ? <Pill tone="grey">Outright purchase</Pill> : <Pill tone="blue">Consignment</Pill>);

export function Tabs({items}: {items: {href: string; label: string; active: boolean}[]}) {
  return (
    <nav className="grid h-12 max-w-md auto-cols-fr grid-flow-col gap-0.5 rounded-full border border-[#d4c5ab] bg-[#fffdf9] p-1 print:hidden">
      {items.map((item) => (
        <Link key={item.href} href={to(item.href)} aria-current={item.active ? "page" : undefined} className={`grid place-items-center rounded-full text-sm font-semibold ${item.active ? "flat-nav-active text-sand-50" : "text-forest-700 hover:bg-[#eee7d8]"}`}>{item.label}</Link>
      ))}
    </nav>
  );
}

export const Photo = ({src}: {src: string | null}) => (src ? <Image src={src} alt="" width={48} height={48} className="h-12 w-12 shrink-0 rounded-lg border border-[#e7ddc6] object-cover" /> : <span aria-hidden className="h-12 w-12 shrink-0 rounded-lg border border-[#e7ddc6] bg-[#eee7d8]" />);

export type Column<T> = {label: string; cell: (row: T) => ReactNode; right?: boolean; nowrap?: boolean};

// A table on a wide screen, a stack of labelled rows on a phone. The first column is the row's title.
export function DataTable<T extends {id: string}>({columns, rows, empty}: {columns: Column<T>[]; rows: T[]; empty: string}) {
  if (!rows.length) return <p className="py-3 text-sm text-forest-600">{empty}</p>;
  return (
    <div>
      <div className="hidden overflow-x-auto sm:block print:block">
        <table className="w-full text-left text-sm text-forest-900">
          <thead>
            <tr>
              {columns.map((column) => (
                <th key={column.label} scope="col" className={`${smallLabel} pb-2 pr-4 last:pr-0 ${column.right ? "text-right" : ""}`}>
                  {column.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id} className="border-t border-[#e7ddc6] align-top">
                {columns.map((column) => (
                  <td key={column.label} className={`py-3 pr-4 last:pr-0 ${column.right ? "whitespace-nowrap text-right tabular-nums" : ""} ${column.nowrap ? "whitespace-nowrap" : ""}`}>
                    {column.cell(row)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="sm:hidden print:hidden">
        {rows.map((row) => (
          <li key={row.id} className="space-y-1.5 border-t border-[#e7ddc6] py-3.5 text-sm text-forest-900 first:border-t-0">
            <div className="font-semibold">{columns[0].cell(row)}</div>
            {columns.slice(1).map((column) => {
              const value = column.cell(row);
              return value === null || value === "" ? null : (
                <div key={column.label} className="flex items-start justify-between gap-4">
                  <span className="shrink-0 text-forest-500">{column.label}</span>
                  <span className="min-w-0 text-right">{value}</span>
                </div>
              );
            })}
          </li>
        ))}
      </ul>
    </div>
  );
}

export const RowLink = ({href, children}: {href: string; children: ReactNode}) => (
  <Link href={to(href)} prefetch={false} className="-my-1 inline-block py-1 font-semibold text-forest-900 underline decoration-[#d4c5ab] underline-offset-4 hover:decoration-forest-700">
    {children}
  </Link>
);

export function Pager({path, params, page, total}: {path: string; params: Params; page: number; total: number}) {
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const href = (next: number) => {
    const query = new URLSearchParams();
    for (const [name, value] of Object.entries(params)) if (typeof value === "string" && value && name !== "page") query.set(name, value);
    if (next > 1) query.set("page", String(next));
    return to(query.size ? `${path}?${query}` : path);
  };
  const arrow = "grid h-9 w-9 place-items-center rounded-full border border-[#d4c5ab] text-forest-700";
  if (!total) return null;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#e7ddc6] pt-4 text-xs text-forest-600">
      <span>
        {total.toLocaleString("en-GB")} in total
      </span>
      {pages > 1 ? (
        <nav aria-label="Pages" className="flex items-center gap-3">
          {page > 1 ? <Link href={href(Math.min(page - 1, pages))} aria-label="Previous page" className={arrow}><ChevronLeft className="h-4 w-4" /></Link> : <span className={`${arrow} opacity-40`}><ChevronLeft className="h-4 w-4" /></span>}
          <span>Page {page} of {pages}</span>
          {page < pages ? <Link href={href(page + 1)} aria-label="Next page" className={arrow}><ChevronRight className="h-4 w-4" /></Link> : <span className={`${arrow} opacity-40`}><ChevronRight className="h-4 w-4" /></span>}
        </nav>
      ) : null}
    </div>
  );
}

export function Facts({items}: {items: [string, ReactNode][]}) {
  return (
    <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {items.filter(([, value]) => value !== null && value !== "" && value !== undefined).map(([label, value]) => (
        <div key={label} className="min-w-0">
          <dt className={smallLabel}>{label}</dt>
          <dd className="mt-0.5 whitespace-pre-line break-words text-sm text-forest-900">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Totals({items}: {items: [string, string][]}) {
  return (
    <dl className="grid grid-cols-2 gap-x-4 gap-y-4 sm:grid-cols-4">
      {items.map(([label, value]) => (
        <div key={label} className="min-w-0">
          <dt className="text-xs text-forest-600">{label}</dt>
          <dd className="mt-0.5 text-base font-semibold text-forest-900">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
