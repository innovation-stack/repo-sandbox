import { readFileSync } from "node:fs";
import type { ServiceAnswer } from "../providers/azure-sandbox-service";

// Answers recorded once from the real sandbox service, with every id, host, token and secret value replaced by a
// placeholder, kept in `recorded/<operation>/<case>[@<version>].json`. They are re-recorded, never edited by hand: a
// test that replays one stands on what the service really said.

/** One recorded call: what was sent and what the service answered. */
export type Recorded = {
    readonly request: {
        readonly method: string;
        readonly path: string;
        readonly query: Readonly<Record<string, string>>;
        readonly body: unknown;
    };
    readonly response: {
        readonly status: number;
        readonly headers: Readonly<Record<string, string>>;
        readonly body: unknown;
    };
};

/**
 * A recorded call.
 * @param name the operation and case, as `exec/success@2026-09-01-preview`
 * @returns the call
 */
export const recorded = (name: string): Recorded =>
    JSON.parse(readFileSync(new URL(`./recorded/${name}.json`, import.meta.url), "utf8")) as Recorded;

/** A long string the recording kept as its first characters and its length. */
const shortened = /^([\s\S]*)\.\.\.\((\d+) chars\)$/;

/**
 * A recorded body made whole again: a string kept short grows back to its recorded length from its own first
 * character, a number kept as `<NUMBER>` becomes one, and each placeholder given is replaced.
 * @param value the recorded body or a part of it
 * @param placeholders what each placeholder stands for
 * @returns the body as the service sent it, but for the values that were hidden
 */
const restored = (value: unknown, placeholders: Readonly<Record<string, string>> = {}): unknown => {
    if (typeof value === "string") {
        if (value === "<NUMBER>") {
            return 1;
        }
        const cut = shortened.exec(value);
        const whole = cut === null ? value : (cut[1] ?? "").padEnd(Number(cut[2]), (cut[1] ?? "").slice(0, 1) || " ");
        return Object.entries(placeholders).reduce(
            (text, [placeholder, real]) => text.replaceAll(placeholder, real),
            whole,
        );
    }
    if (Array.isArray(value)) {
        return value.map((each) => restored(each, placeholders));
    }
    if (typeof value === "object" && value !== null) {
        return Object.fromEntries(Object.entries(value).map(([key, each]) => [key, restored(each, placeholders)]));
    }
    return value;
};

/**
 * The service's recorded answer, as a provider reads it.
 * @param call the recorded call
 * @param body the body to answer in its place, when a test needs the recorded envelope around its own values
 * @param placeholders what each placeholder stands for
 * @returns the answer
 */
export const answerOf = (
    call: Recorded,
    body: unknown = call.response.body,
    placeholders: Readonly<Record<string, string>> = {},
): ServiceAnswer => {
    const whole = restored(body, placeholders);
    const text =
        whole === null || whole === undefined
            ? ""
            : typeof whole === "object" && "_text" in whole && typeof whole._text === "string"
              ? whole._text
              : JSON.stringify(whole);
    return {
        status: call.response.status,
        headers: new Headers(call.response.headers),
        body: new TextEncoder().encode(text),
        truncated: false,
    };
};
