import { PROJECT_NAME_NEEDS_LETTERS_OR_DIGITS } from "@repo-sandbox/http-api/error-codes";
import { expect, test } from "@playwright/test";
import { Schema } from "effect";
import { createReadyOrganization } from "../support/create";
import { decodeBody } from "../support/decode";

const NeedsLettersBody = Schema.Struct({ code: Schema.Literal(PROJECT_NAME_NEEDS_LETTERS_OR_DIGITS) });

test.describe("creating a project from a name of non-Latin letters", () => {
    test("answers 422 with the code that tells the person to use letters or digits", async ({ request }) => {
        const organization = await createReadyOrganization(request);
        const response = await request.post(`/api/organizations/${organization.slug}/projects`, {
            data: { name: "支付系统" },
        });
        expect(response.status()).toBe(422);
        expect(await decodeBody(NeedsLettersBody, response)).toEqual({ code: PROJECT_NAME_NEEDS_LETTERS_OR_DIGITS });
    });
});
