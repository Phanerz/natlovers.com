import {sql} from "drizzle-orm";
import {db} from "@/lib/db";

// A number that goes up whenever anything the admin pages show is added, changed or removed. Postgres
// keeps these counts itself, so asking is quick however much data there is, and nothing can be missed by
// forgetting to report a change. Sign-in and rate-limit housekeeping is left out.
export async function changeStamp(): Promise<string> {
  const [row] = await db.execute<{stamp: string}>(sql`
    select coalesce(sum(n_tup_ins + n_tup_upd + n_tup_del), 0)::text as stamp from pg_stat_user_tables
    where schemaname = 'public' and relname not in ('session', 'account', 'verificationToken', 'rate_limit_hits')`);
  return row.stamp;
}
