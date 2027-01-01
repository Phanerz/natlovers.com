import {redirect} from "next/navigation";

// Stock is set beside each product now, with the Ready Stock / Open Order switch. Old links come here.
export default function MiminStockPage() {
  redirect("/mimin?tab=manage");
}
