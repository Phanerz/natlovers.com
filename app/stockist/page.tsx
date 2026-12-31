import Link from "next/link";
import {Filters} from "@/components/stockist/filters";
import {ImportPanel} from "@/components/stockist/forms";
import {DataTable, PageHead, Panel, mainButton, to} from "@/components/stockist/ui";
import {YearChart} from "@/components/stockist/year-chart";
import {saleChannelLabels, type SaleChannel} from "@/lib/sale-shared";
import {getOverview, one, stockistOptions, type Params} from "@/lib/stockist/read";
import {MONTHS, formatDay, rupiah} from "@/lib/stockist/shared";
import {signedOut} from "./page-guard";

function Change({now, before}: {now: number; before: number}) {
  if (!before) return <span className="text-forest-500">{now ? "New" : "–"}</span>;
  const change = ((now - before) / before) * 100;
  return <span className={`font-semibold ${change < 0 ? "text-[#a4402b]" : "text-[#3f7a4a]"}`}>{change >= 0 ? "+" : ""}{change.toFixed(1)}%</span>;
}

export default async function OverviewPage({searchParams}: {searchParams: Promise<Params>}) {
  if (await signedOut()) return null;
  const params = await searchParams;
  const [data, stockists] = await Promise.all([getOverview(one(params, "year")), stockistOptions()]);
  const net = one(params, "show") === "net";
  const pick = (cell: {sales: number; earned: number}) => (net ? cell.sales : cell.earned);
  const {year, running} = data;
  const groups = [...new Set(stockists.flatMap((stockist) => stockist.groupName ?? []))];
  const compared = running ? `1 Jan to ${formatDay(data.cutoff).replace(/ \d{4}$/, "")}, both years` : "Both full years";
  const waiting = [
    {label: "Ready to bill", value: data.unbilled.months, note: data.unbilled.months ? rupiah(data.unbilled.amount) : "All billed", href: "/stockist/bills"},
    {label: "Bills not paid", value: data.unpaid.bills, note: data.unpaid.bills ? rupiah(data.unpaid.amount) : "All paid", href: "/stockist/bills?state=open"},
    {label: "Draft deliveries", value: data.drafts.delivery, note: "Not yet received", href: "/stockist/deliveries?state=draft"},
    {label: "Draft returns", value: data.drafts.return, note: "Not yet counted", href: "/stockist/returns?state=draft"}
  ];
  const yearColumns = <T extends {now: {sales: number; earned: number; pieces: number}; before: {sales: number; earned: number; pieces: number}}>() => [
    {label: String(year), right: true, cell: (row: T) => rupiah(pick(row.now))},
    {label: String(year - 1), right: true, cell: (row: T) => rupiah(pick(row.before))},
    {label: "Change", right: true, cell: (row: T) => <Change now={pick(row.now)} before={pick(row.before)} />},
    {label: "Pieces", right: true, cell: (row: T) => `${row.now.pieces} / ${row.before.pieces}`}
  ];
  return (
    <>
      <PageHead title="Every sale, year on year" intro="Hotels and stores, direct sales and the website together.">
        <Link href={to("/stockist/sales/new")} className={mainButton}>Record a sale</Link>
        <ImportPanel kind="sales" groups={groups} />
      </PageHead>
      <Filters
        filters={[
          {kind: "select", name: "year", label: "Year", value: String(year), options: data.years.map((value) => ({value: String(value), label: String(value)}))},
          {kind: "select", name: "show", label: "Amount shown", options: [{value: "", label: "What Natlovers receives"}, {value: "net", label: "What customers paid"}]}
        ]}
      />
      <Panel>
        <div className="flex flex-wrap items-end gap-x-10 gap-y-4">
          <div>
            <p className="text-sm text-forest-600">{net ? "Net sales" : "Natlovers receives"} in {year}</p>
            <p className="mt-1 text-4xl font-semibold tracking-tight text-forest-900">{rupiah(pick(data.total.now))}</p>
          </div>
          <div className="text-sm text-forest-700">
            <p><Change now={pick(data.total.now)} before={pick(data.total.before)} /> against {rupiah(pick(data.total.before))} in {year - 1}</p>
            <p className="text-forest-500">{compared}</p>
          </div>
        </div>
        <YearChart year={year} months={data.months.map((month) => ({now: pick(month.now), before: pick(month.before)}))} />
      </Panel>
      <ul className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {waiting.map((item) => (
          <li key={item.label}>
            <Link href={to(item.href)} prefetch={false} className="block h-full rounded-xl border border-[#d4c5ab] bg-[#fffaf1] p-4 hover:border-forest-400">
              <span className="block text-sm text-forest-600">{item.label}</span>
              <span className="mt-1 block text-2xl font-semibold text-forest-900">{item.value}</span>
              <span className="block text-xs text-forest-500">{item.note}</span>
            </Link>
          </li>
        ))}
      </ul>
      <div className="grid items-start gap-6 2xl:grid-cols-2">
        <Panel title="By stockist">
          <DataTable rows={data.places.map((place) => ({...place, id: place.name}))} empty="No stockist sales in these years yet." columns={[{label: "Stockist", cell: (row) => <>{row.name}{row.group ? <span className="block text-xs font-normal text-forest-500">{row.group}</span> : null}</>}, ...yearColumns<(typeof data.places)[number] & {id: string}>()]} />
        </Panel>
        <Panel title="By channel">
          <DataTable rows={data.channels.map((channel) => ({...channel, id: channel.channel}))} empty="" columns={[{label: "Channel", cell: (row) => saleChannelLabels[row.channel as SaleChannel]}, ...yearColumns<(typeof data.channels)[number] & {id: string}>()]} />
        </Panel>
      </div>
      <Panel title="By month">
        <DataTable
          rows={data.months.map((month, index) => ({...month, id: MONTHS[index]}))}
          empty=""
          columns={[{label: "Month", cell: (row) => row.id}, ...yearColumns<(typeof data.months)[number] & {id: string}>()]}
        />
        {running ? <p className="text-xs text-forest-500">Months show {year - 1} in full. The totals and the other tables compare the same days.</p> : null}
      </Panel>
    </>
  );
}
