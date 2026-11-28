# Server data: queries and mutations

- A loader primes data with `context.queryClient.query({ ...opts, staleTime: "static" })` and the component reads the same options with `useSuspenseQuery(opts)`; data that changes while a screen is open takes a function returning `"static"` once it is final. Why: the request starts before render, and the data is typed and never undefined.
- A mutation's `onSuccess` returns `invalidateQueries` for every key it changes, by the narrowest prefix that covers it. Why: the mutation stays pending until fresh data arrives, so the screen never shows stale data after "saved".
