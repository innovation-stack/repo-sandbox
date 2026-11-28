import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { m } from "@/lib/paraglide/messages.js";
import type { OrganizationAnswer } from "@/features/project/answers-by-name";
import { OrganizationDetails } from "./organization-details";

// An organization's Details as a person reads them: the words the page shows for the answer the api gave.

/** What a person reads on the page: its text, without the markup. */
const shown = (status: string, failureReason?: string) =>
    renderToStaticMarkup(
        <OrganizationDetails
            organization={{
                name: "Acme",
                addressName: "acme",
                status: status as OrganizationAnswer["status"],
                failureReason: failureReason as OrganizationAnswer["failureReason"],
                projects: [],
            }}
            outOfDate={false}
        />,
    ).replace(/<[^>]*>/g, " ");

const cloudDetail =
    /azure|vault|subscription|tenant|principal|region|resource group|audit workspace|secret store|sandbox group|https?:|\/subscriptions\//i;

describe("an organization's details", () => {
    it.each([
        ["preparing", undefined],
        ["ready", undefined],
        ["failed", "timeout"],
        ["deleting", undefined],
        ["deletion failed", "timeout"],
    ])("show no cloud resource detail when the organization is %s", (status, reason) => {
        expect(shown(status, reason)).not.toMatch(cloudDetail);
    });

    it("shows the general word for a status it has no word for, never the status itself", () => {
        const page = shown("moving house");

        expect(page).toContain(m.organization_status_unknown());
        expect(page).not.toContain("moving house");
    });

    it("shows the general reason for a reason it has no words for, never the code itself", () => {
        const page = shown("failed", "meteor strike");

        expect(page).toContain(m.organization_failure_reason_unknown());
        expect(page).not.toContain("meteor strike");
    });
});
