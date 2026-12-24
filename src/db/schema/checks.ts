import { sql, type AnyColumn } from "drizzle-orm";

// A day that exists in that month. 29 February does, because these dates come back every year.
export const isDayOfYear = (day: AnyColumn, month: AnyColumn) =>
  sql`${month} between 1 and 12 and ${day} between 1 and
        case when ${month} = 2 then 29 when ${month} in (4, 6, 9, 11) then 30 else 31 end`;
