import {notFound} from "next/navigation";
import {Drive} from "@/components/stockist/drive";
import {Filters} from "@/components/stockist/filters";
import {PageHead} from "@/components/stockist/ui";
import {getDrive, one, type Params} from "@/lib/stockist/read";
import {signedOut} from "../page-guard";

export default async function DocumentsPage({searchParams}: {searchParams: Promise<Params>}) {
  if (await signedOut()) return null;
  const params = await searchParams;
  const [folder, search] = [one(params, "folder"), one(params, "q")];
  const data = await getDrive(folder, search);
  if (!data) notFound();
  return (
    <>
      <PageHead title="Documents" intro="Files attached to deliveries and bills are stored in a folder for each stockist. Access is limited to administrators." />
      {/* A new search box for every folder, so what was typed does not stay behind. */}
      <Filters key={folder} filters={[{kind: "search", label: "Search in Documents"}]} />
      <Drive key={`${folder}-${search ? "search" : ""}`} data={data} folder={folder || null} searching={Boolean(search)} />
    </>
  );
}
