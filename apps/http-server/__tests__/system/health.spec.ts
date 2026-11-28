import { Health } from "@repo-sandbox/http-api/system/group";
import { expect, test } from "@playwright/test";
import { decodeBody } from "../support/decode";

test.describe("the api", () => {
    test("answers /health while it can serve requests", async ({ request }) => {
        const response = await request.get("/api/health");
        expect(response.status()).toBe(200);
        expect(await decodeBody(Health, response)).toEqual(new Health({ status: "ok" }));
    });
});
