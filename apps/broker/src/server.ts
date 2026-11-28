import { BrokerApi } from "@repo-sandbox/http-api/broker/group";
import { HttpApiBuilder } from "effect/http-api";
import { Layer } from "effect";
import { BrokerHandlers } from "./features/broker/handlers";

/**
 * @definition The Broker is the one service that reads a project's secrets and calls its code host for the product; it
 * is not a message queue.
 *
 * Every route of `BrokerApi`, served from its handlers. The services the handlers need (the repositories, the vault
 * door, the code hosts and the code host app) are provided by `main.ts`, or by a test that steers them.
 */
export const BrokerRoutes = HttpApiBuilder.layer(BrokerApi).pipe(Layer.provide(BrokerHandlers));
