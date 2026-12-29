/**
 * Makes reads fail loudly while a page is being made: when the database can't
 * be reached or fails (not when it refuses a request), the page's error screen
 * with "try again" shows, instead of a page full of zeros and empty lists.
 */
type Result = { error: { message: string; code?: string } | null; status: number };
type Builder = { then: (ok?: ((r: Result) => unknown) | null, bad?: ((e: unknown) => unknown) | null) => PromiseLike<unknown> };

export const isOutage = (r: Result) => Boolean(r.error) && (r.status === 0 || r.status === 401 || r.status === 429 || r.status >= 500);

export function strictReads<T extends { from: (table: never) => unknown }>(client: T): T {
  const from = client.from.bind(client) as (table: string) => { select: (...args: unknown[]) => Builder };
  (client as { from: unknown }).from = (table: string) => {
    const query = from(table);
    const select = query.select.bind(query);
    // Filters added later return the same builder, so this one change covers the whole chain.
    query.select = (...args) => {
      const builder = select(...args);
      const then = builder.then.bind(builder);
      builder.then = (ok, bad) =>
        then((r) => {
          if (isOutage(r)) throw new Error(`Could not read ${table}: ${r.error!.message || r.status}`);
          return r;
        }).then(ok as never, bad as never);
      return builder;
    };
    return query;
  };
  return client;
}
