import type pg from "pg";

// Anything with a .query(sql, params) method: the pool in production, or a stand-in in tests.
export type Db = Pick<pg.Pool, "query">;

// Something that can also hand out a dedicated connection, needed for transactions.
export type DbPool = Pick<pg.Pool, "query" | "connect">;
