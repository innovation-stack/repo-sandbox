# agents: the program in a sandbox that answers prompts through pi-durable and the pi SDK

Stack: TypeScript, Effect 4; `pi-durable`, `pi-ai` and `chord` are experimental and move together, at one exact version.

- Only a command run in the sandbox reaches it: `main.ts` serves on the sandbox's own address, and its `ask` and `status` commands call that.
- One request key is one conversation: a repeated key returns the first request and never asks the model again.
- A model failure is a typed status that carries the provider's text; no span, log or error holds a prompt, an answer or that text.
- The sandbox holds a placeholder, never the model's key: the sandbox service adds it to calls to the model's endpoint.
- Only a test imports `src/testing/`, whose stand-in answers in place of the model.

## Verify

- `bun run verify`
