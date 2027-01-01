import Link from "next/link";
import {notFound} from "next/navigation";
import {Money, RateNote} from "@/components/money";
import {CountForm, PressButton, StockistForm} from "@/components/stockist/forms";
import {DataTable, PageHead, Panel, PiecesHeld, Pill, quietButton, RowLink, to} from "@/components/stockist/ui";
import {getStock, productOptions, stockistOptions, getStockist} from "@/lib/stockist/read";
import {currentRate} from "@/lib/rates";
import {signedOut} from "../../page-guard";

export default async function StockistPage({params}: {params: Promise<{id: string}>}) {
  if (await signedOut()) return null;
  const {id} = await params;
  const [stockist, stock, products, all, rate] = await Promise.all([getStockist(id), getStock(id), productOptions(), stockistOptions(), currentRate()]);
  if (!stockist) notFound();
  const pieces = stock.reduce((sum, row) => sum + Math.max(0, row.onHand), 0);
  return (
    <>
      <PageHead title={stockist.name} back={{href: "/stockist/locations", label: "Stockists"}} intro={stockist.isActive ? stockist.address : <Pill tone="grey">Archived</Pill>}>
        <Link href={to(`/stockist/sales/new?stockist=${id}`)} className={quietButton}>Record sale</Link>
        <Link href={to(`/stockist/deliveries/new?stockist=${id}`)} className={quietButton}>New delivery</Link>
        <Link href={to(`/stockist/sales?stockist=${id}&from=2000-01-01`)} className={quietButton}>View sales</Link>
        <PressButton press={{do: stockist.isActive ? "archive" : "restore", what: "stockist", id}}>{stockist.isActive ? "Archive" : "Restore"}</PressButton>
      </PageHead>
      <Panel title={`Stock held: ${pieces} ${pieces === 1 ? "piece" : "pieces"}`} action={stock.length ? <a href={`/api/admin/stockist/export?type=stock&stockist=${id}`} className={quietButton}>Export</a> : null}>
        <RateNote rate={rate} prices />
        <DataTable
          rows={stock.map((row) => ({...row, id: row.productId}))}
          empty="No stock recorded."
          columns={[
            {label: "Product", cell: (row) => <RowLink href={`/stockist/products/${row.productId}`}>{row.name}</RowLink>},
            {label: "Code", nowrap: true, cell: (row) => row.code},
            {label: "Retail price", right: true, cell: (row) => <Money idr={row.retailPriceIdr} rate={rate} />},
            {label: "Pieces held", right: true, cell: (row) => <PiecesHeld count={row.onHand} />}
          ]}
        />
      </Panel>
      <Panel title="Stock Adjustment"><CountForm stockistId={id} products={products} /></Panel>
      <Panel title="Details"><StockistForm key={id} stockist={stockist} groups={[...new Set(all.flatMap((row) => row.groupName ?? []))]} /></Panel>
    </>
  );
}
