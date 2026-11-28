import { describe, expect, it } from "vitest";
import { withAddressListed } from "./settings";

// This machine's address joins the broker's addresses in .env.local and never pushes another out, since a network the
// machine left may come back and a vault made for it still lets only that address through.

describe("this machine's address among the broker's addresses", () => {
    it("adds the address and keeps those listed, once", () => {
        const text = "PORT=4000\nAZURE_BROKER_ADDRESSES=203.0.113.7\n";

        const listed = withAddressListed(text, "198.51.100.4");

        expect(listed).toBe("PORT=4000\nAZURE_BROKER_ADDRESSES=203.0.113.7,198.51.100.4\n");
        expect(withAddressListed(listed, "198.51.100.4")).toBe(listed);
    });

    it("sets the addresses when the file only names them in a comment", () => {
        expect(withAddressListed("# AZURE_BROKER_ADDRESSES=\n", "198.51.100.4")).toBe(
            "# AZURE_BROKER_ADDRESSES=\nAZURE_BROKER_ADDRESSES=198.51.100.4\n",
        );
    });
});
