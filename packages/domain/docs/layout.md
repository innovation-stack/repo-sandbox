# Layout: how a capability sits in the domain layer

- A capability is a business area, named once as a singular kebab-case noun (`project`, `code-host`); its folder `src/<capability>/` carries that name in every layer that has something for it, and a layer has no empty folder for one. Its files are `model.ts` (entities, value types, states and the invariants a type or a pure function holds), `errors.ts` (the tagged errors an operation fails with), `ports.ts` (what it needs from storage, as Effect services with domain types only) and `operations.ts` (its use cases, written against the ports).
- `storage/` is the one folder that is not a business area: it holds only `errors.ts`, the `StorageUnavailable` every port that touches a store can fail with.
- A transaction never appears in a port: a port method that must write several things is one atomic method, and `db` implements it in one transaction.
- This layer has no runtime API, so nothing here reads a clock or a random source except through a port; the repository, in `db`, makes an id.
