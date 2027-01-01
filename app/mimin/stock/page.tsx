import {redirect} from "next/navigation";
import {signedOut} from "@/lib/auth";

// Stock is set beside each product now, with the Ready Stock / Open Order switch. Old links come here.
export default async function MiminStockPage() {
  if (await signedOut()) return null;
  redirect("/mimin?tab=manage");
}
