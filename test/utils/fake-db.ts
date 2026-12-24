import { getTableColumns, type Table } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import type { Pool } from 'pg';

/**
 * A real Drizzle instance on top of a stubbed `pg` client: queries are built
 * for real, so tests can check their conditions, but nothing connects anywhere.
 */
export function createFakeDb() {
  const query = vi.fn().mockResolvedValue({ rows: [] });
  const db = drizzle({ client: { query } as unknown as Pool });

  return {
    db,
    query,
    /** Rows returned by the next query, values in the order of selected columns */
    nextRows: (...rows: unknown[][]) => query.mockResolvedValueOnce({ rows }),
    /** Executed statements with the parameters put in place of $1, $2... */
    statements: () =>
      query.mock.calls.map(([config, params]) =>
        (config as { text: string }).text.replace(
          /\$(\d+)/g,
          (_, n) => `'${String((params as unknown[])[Number(n) - 1])}'`,
        ),
      ),
  };
}

/** Converts an object to a driver row, in the order of the table's columns */
export const toRow = <T extends Table>(table: T, value: T['$inferSelect']) =>
  Object.keys(getTableColumns(table)).map(
    (key) => (value as Record<string, unknown>)[key],
  );
