import {Panel} from "@/components/stockist/ui";
import type {CustomersByCountryRow} from "@/lib/customers";

export function CustomersByCountryCard({rows}: {rows: CustomersByCountryRow[]}) {
  return (
    <Panel title="Customers by country">
      <p className="!mt-1 text-sm text-forest-600">From the saved address, or the country code of the phone number when there is no address.</p>
      {rows.length ? (
        <div className="admin-rows">
          {rows.map((row) => (
            <div key={row.country ?? "unassigned"} className="flex items-center justify-between gap-3 py-3.5 text-sm">
              <span className={row.country ? "text-forest-900" : "text-forest-600"}>{row.country ?? "No address or phone number yet"}</span>
              <span className="shrink-0 text-forest-600">
                <span className="font-semibold text-forest-900">{row.count}</span> ({row.percentage}%)
              </span>
            </div>
          ))}
        </div>
      ) : (
        <p className="text-sm text-forest-600">No customers yet.</p>
      )}
    </Panel>
  );
}
