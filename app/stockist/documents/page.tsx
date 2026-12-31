import {Filters} from "@/components/stockist/filters";
import {PressButton, UploadButton} from "@/components/stockist/forms";
import {DataTable, PageHead, Pager, Panel, quietButton} from "@/components/stockist/ui";
import {searchFiles, type Params} from "@/lib/stockist/read";
import {signedOut} from "../page-guard";

export default async function DocumentsPage({searchParams}: {searchParams: Promise<Params>}) {
  if (await signedOut()) return null;
  const params = await searchParams;
  const {rows, total, page} = await searchFiles(params);
  const exported = new URLSearchParams({type: "documents"});
  for (const name of ["q", "from", "to"]) if (typeof params[name] === "string" && params[name]) exported.set(name, params[name] as string);
  return (
    <>
      <PageHead title="Documents" intro="Every file kept in the portal, including those added to a delivery or a bill. Only admins can open them.">
        <UploadButton />
        {total ? <a href={`/api/admin/stockist/export?${exported}`} className={quietButton}>Export</a> : null}
      </PageHead>
      <Filters filters={[{kind: "search", label: "Search name or stockist"}, {kind: "date", name: "from", label: "From"}, {kind: "date", name: "to", label: "To"}]} />
      <Panel>
        <DataTable
          rows={rows}
          empty="No documents match."
          columns={[
            {label: "Name", cell: (row) => <a href={`/api/admin/stockist/files/${row.id}`} target="_blank" rel="noopener" className="break-words font-semibold underline decoration-[#d4c5ab] underline-offset-4">{row.fileName}</a>},
            {label: "Added", nowrap: true, cell: (row) => row.createdAt.toLocaleString("en-GB", {timeZone: "Asia/Jakarta", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit"})},
            {label: "Stockist", cell: (row) => row.stockistName ?? ""},
            {label: "Added by", cell: (row) => row.uploadedByEmail},
            {label: "Action", right: true, cell: (row) => <PressButton tone="danger" press={{do: "delete-file", id: row.id, name: row.fileName}}>Delete</PressButton>}
          ]}
        />
        <Pager path="/stockist/documents" params={params} page={page} total={total} />
      </Panel>
    </>
  );
}
