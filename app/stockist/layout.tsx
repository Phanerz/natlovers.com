import "@/app/admin.css";
import {after} from "next/server";
import {AdminSignIn} from "@/components/admin/admin-sign-in";
import {StockistNav} from "@/components/stockist/nav";
import {getSession, isAdminEmail} from "@/lib/auth";
import {updateRates} from "@/lib/rates";
import {LiveUpdates} from "@/components/live-updates";

export const metadata = {title: "Stockist portal", robots: {index: false, follow: false}};

// Only the shop's own admins get in; stockists have no accounts. Each page and action checks again
// (see page-guard.ts and lib/stockist/actions.ts), because a layout alone does not protect them.
export default async function StockistLayout({children}: {children: React.ReactNode}) {
  const email = (await getSession())?.user?.email;
  if (!email || !isAdminEmail(email)) {
    return (
      <main>
        <AdminSignIn />
      </main>
    );
  }
  // Adds today's exchange rate once it is out, without keeping the page waiting.
  after(updateRates);

  return (
    <main className="admin-shell stockist-portal mx-auto w-full px-4 py-5 sm:px-6 lg:px-8">
      <div className="admin-frame">
        <StockistNav />
        <div className="admin-page min-w-0 space-y-6">
          {children}
          <LiveUpdates />
        </div>
      </div>
    </main>
  );
}
