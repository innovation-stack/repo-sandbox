# Endpoints: the contract

- A `Schema.Class` takes its description on its `Schema.Struct`, so it reaches the encoded component; a header's goes on its `Schema.optional(…)`, because headers are encoded as strings.
- Endpoint and group names are the glossary's code names.
- Add optional fields and new endpoints first, and remove old ones in a later release, as with the [schema](../../db/docs/schema-changes.md): api rolls out while the previous version still runs.
- `BrokerApi` (`src/broker/group.ts`) is the product's contract with the broker, a second `HttpApi` that `Api` does not include and http-server does not serve; `broker-openapi.json` is its committed copy.
- Every broker call names its organization in its address, so a call without one cannot be encoded; a key is a `Schema.RedactedFromValue` payload field that no answer repeats.
