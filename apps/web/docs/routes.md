# Routes and the router

web is a TanStack Router SPA on Vite, not TanStack Start: no SSR and no server functions. Why: screens are for signed-in people, so SSR's gains reach almost no one while its cost (a second server, code that runs on both sides) lands on every screen, and api already serves as the backend for the frontend on the same origin. `window` and `localStorage` stay in small adapters in `src/lib/`, so a later move to Start stays cheap.

`src/router.tsx` is the composition root: its context holds one `QueryClient` and one `ManagedRuntime`, and routes reach both through `context`, not a module import. Why: tests render a route with a seeded `QueryClient` and a test runtime.
