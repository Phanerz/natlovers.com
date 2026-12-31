import Link from "next/link";
import {notFound} from "next/navigation";
import {CountForm, PressButton, StockistForm} from "@/components/stockist/forms";
import {DataTable, PageHead, Panel, Pill, RowLink, quietButton, to} from "@/components/stockist/ui";
import {getStock, productOptions, stockistOptions, getStockist} from "@/lib/stockist/read";
import {rupiah} from "@/lib/stockist/shared";
import {signedOut} from "../../page-guard";

export default async function StockistPage({params}: {params: Promise<{id: string}>}) {
  if (await signedOut()) return null;
  const {id} = await params;
  const [stockist, stock, products, all] = await Promise.all([getStockist(id), getStock(id), productOptions(), stockistOptions()]);
  if (!stockist) notFound();
  const pieces = stock.reduce((sum, row) => sum + row.onHand, 0);
  return (
    <>
      <PageHead title={stockist.name} back={{href: "/stockist/locations", label: "Stockists"}} intro={stockist.isActive ? stockist.address : <Pill tone="grey">Archived</Pill>}>
        <Link href={to(`/stockist/sales/new?stockist=${id}`)} className={quietButton}>Record a sale</Link>
        <Link href={to(`/stockist/deliveries/new?stockist=${id}`)} className={quietButton}>New delivery</Link>
        <Link href={to(`/stockist/sales?stockist=${id}&from=2000-01-01`)} className={quietButton}>All its sales</Link>
        <PressButton press={{do: stockist.isActive ? "archive" : "restore", what: "stockist", id}}>{stockist.isActive ? "Archive" : "Restore"}</PressButton>
      </PageHead>
      <Panel title={`Stock there: ${pieces} ${pieces === 1 ? "piece" : "pieces"}`} action={stock.length ? <a href={`/api/admin/stockist/export?type=stock&stockist=${id}`} className={quietButton}>Export</a> : null}>
        <DataTable
          rows={stock.map((row) => ({...row, id: row.productId}))}
          empty="Nothing is recorded there yet."
          columns={[
            {label: "Product", cell: (row) => <RowLink href={`/stockist/products/${row.productId}`}>{row.name}</RowLink>},
            {label: "Code", nowrap: true, cell: (row) => row.code},
            {label: "Price in the shop", right: true, cell: (row) => rupiah(row.retailPriceIdr)},
            {label: "Pieces", right: true, cell: (row) => row.onHand}
          ]}
        />
      </Panel>
      <Panel title="Correct the stock"><CountForm stockistId={id} products={products} /></Panel>
      <Panel title="Details"><StockistForm key={id} stockist={stockist} groups={[...new Set(all.flatMap((row) => row.groupName ?? []))]} /></Panel>
    </>
  );
}
