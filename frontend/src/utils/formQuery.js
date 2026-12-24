/**
 * Options of a query that fills a form: read fresh once, then left alone. A second answer (after a
 * lost connection, or in place of a cached one) would replace what the person is typing.
 * Give it a key of its own, so that nothing else refreshes it.
 */
export const FORM_QUERY = { gcTime: 0, staleTime: Infinity, refetchOnWindowFocus: false, refetchOnReconnect: false };
