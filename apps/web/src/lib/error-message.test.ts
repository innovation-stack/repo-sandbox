import { STORAGE_UNAVAILABLE } from "@repo-sandbox/http-api/error-codes";
import { describe, expect, it } from "vitest";
import { errorMessage } from "./error-message";
import { m } from "./paraglide/messages.js";

describe("errorMessage", () => {
    it("shows the message of a known code", () => {
        expect(errorMessage({ code: STORAGE_UNAVAILABLE })).toBe(m.error_storage_unavailable());
    });

    it.each([{ code: "A_CODE_ADDED_LATER" }, { code: 503 }, new Error("fetch failed"), undefined])(
        "shows the generic message for %o",
        (error) => {
            expect(errorMessage(error)).toBe(m.error_unknown());
        },
    );
});
