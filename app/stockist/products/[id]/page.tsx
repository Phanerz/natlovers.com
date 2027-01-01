import {notFound} from "next/navigation";
import {PressButton, ProductForm} from "@/components/stockist/forms";
import {Notes} from "@/components/stockist/notes";
import {DataTable, PageHead, Panel, PiecesHeld, Pill, RowLink} from "@/components/stockist/ui";
import {catalogueOptions, getProduct} from "@/lib/stockist/read";
import {signedOut} from "../../page-guard";

export default async function ProductPage({params}: {params: Promise<{id: string}>}) {
  if (await signedOut()) return null;
  const [product, catalogue] = await Promise.all([getProduct((await params).id), catalogueOptions()]);
  if (!product) notFound();
  return (
    <>
      <PageHead title={product.name} back={{href: "/stockist/products", label: "Products"}} intro={product.isActive ? product.code : <>{product.code} <Pill tone="grey">Archived</Pill></>}>
        <PressButton press={{do: product.isActive ? "archive" : "restore", what: "product", id: product.id}}>{product.isActive ? "Archive" : "Restore"}</PressButton>
      </PageHead>
      <Panel><ProductForm key={product.id} product={product} catalogue={catalogue} /></Panel>
      <Panel title="Where it is">
        <DataTable rows={product.stock.map((row) => ({...row, id: row.stockistId}))} empty="No stockist has this in stock." columns={[{label: "Stockist", cell: (row) => <RowLink href={`/stockist/locations/${row.stockistId}`}>{row.stockistName}</RowLink>}, {label: "Pieces", right: true, cell: (row) => <PiecesHeld count={row.onHand} />}]} />
      </Panel>
      <Notes subject="product" id={product.id} />
    </>
  );
}
