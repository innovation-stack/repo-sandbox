import { defineDoc, type ConversationId, type SubmissionId } from "@earendil-works/pi-durable";
import { openNodeSqliteStorage } from "@earendil-works/pi-durable/storage/sqlite/node";
import { Effect, Schema } from "effect";
import { mkdir } from "node:fs/promises";
import { dirname } from "node:path";

/** The storage file could not be opened; the program cannot answer anything without it. */
class StorageUnavailable extends Schema.TaggedError<StorageUnavailable>()("StorageUnavailable", {}) {}

/**
 * Opens the program's one SQLite file, making its folder; one program owns it at a time, and what the program committed
 * is there when it is opened again.
 * @param file the file's path
 * @returns the storage, which the harness closes, or `StorageUnavailable`
 */
export const openStorage = (file: string) =>
    Effect.tryPromise({
        try: async () => {
            await mkdir(dirname(file), { recursive: true });
            return await openNodeSqliteStorage(file);
        },
        catch: () => new StorageUnavailable(),
    });

/** How a request ended, as the file keeps it: the answer with its stop reason and usage, or why it failed. */
export type StoredOutcome =
    | {
          readonly status: "done";
          readonly answer: string;
          readonly stopReason: string;
          readonly usage: {
              readonly input: number;
              readonly output: number;
              readonly cacheRead: number;
              readonly cacheWrite: number;
              readonly totalTokens: number;
              readonly cost: number;
          };
      }
    | { readonly status: "failed"; readonly reason: "model error" | "stopped"; readonly text: string };

/**
 * A request the program was given: the conversation it runs in, the input the model is answering now, the highest
 * attempt of a model call seen, and how it ended once it has.
 */
export type StoredRequest = {
    readonly conversation: ConversationId;
    readonly submission: SubmissionId;
    readonly attempt: number;
    readonly outcome: StoredOutcome | null;
};

/**
 * The requests by their request key, in the same file and commits as the conversations, so a request is never known
 * without its conversation or the other way round.
 */
export const Requests = defineDoc<{ byKey: Record<string, StoredRequest> }>({
    kind: "agents.requests",
    version: 1,
    scope: "session",
    initial: () => ({ byKey: {} }),
    // A base every 50 changes bounds what opening the file replays.
    checkpointWhen: (_value, _ops, { deltasSinceBase }) => deltasSinceBase >= 50,
});
