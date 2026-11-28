import type { APIResponse } from "@playwright/test";
import { Schema } from "effect";

/**
 * Decode a response body with an `@repo-sandbox/http-api` schema, so a shape change fails the test.
 * @param schema the endpoint's schema
 * @param response the api's answer, whose status the test has already checked
 * @returns the decoded body
 */
export const decodeBody = async <S extends Schema.Top & { readonly DecodingServices: never }>(
    schema: S,
    response: APIResponse,
): Promise<S["Type"]> => Schema.decodeUnknownSync(schema)(await response.json());
