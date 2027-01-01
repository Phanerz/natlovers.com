import {Panel} from "@/components/stockist/ui";
import type {CustomersByCountryRow} from "@/lib/customers";

export function CustomersByCountryCard({rows}: {rows: CustomersByCountryRow[]}) {
  return (
    <Panel title="Customers by country">
      {rows.length ? (
        <div className="admin-rows">
          {rows.map((row) => (
            <div key={row.country ?? "unassigned"} className="flex items-center justify-between gap-3 py-3.5 text-sm">
              <span className={row.country ? "text-forest-900" : "text-forest-600"}>{row.country ?? "Not known"}</span>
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
