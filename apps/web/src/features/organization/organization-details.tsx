import type { FailureReason } from "@repo-sandbox/domain/organization/model";
import { Detail, DetailList, DetailsSection } from "@repo-sandbox/ui/components/details";
import { TriangleAlert } from "lucide-react";
import { m } from "@/lib/paraglide/messages.js";
import type { OrganizationAnswer } from "@/features/project/answers-by-name";
import { OrganizationStatusBadge } from "./organization-status-badge";

/** The words of each reason a failure can have; a reason the domain adds is a compile error here. */
const reasonWords: Readonly<Record<typeof FailureReason.Type, () => string>> = {
    unauthorized: m.organization_failure_reason_unauthorized,
    forbidden: m.organization_failure_reason_forbidden,
    misconfigured: m.organization_failure_reason_misconfigured,
    "quota exceeded": m.organization_failure_reason_quota_exceeded,
    unreachable: m.organization_failure_reason_unreachable,
    "configuration missing": m.organization_failure_reason_configuration_missing,
    "configuration unreadable": m.organization_failure_reason_configuration_unreadable,
    timeout: m.organization_failure_reason_timeout,
    unknown: m.organization_failure_reason_unknown,
};

/** What a person reads under a status that needs words: what is happening and what to do; the others need none. */
const statusMessages: Readonly<Partial<Record<OrganizationAnswer["status"], () => string>>> = {
    deleting: m.organization_status_message_deleting,
    "deletion failed": m.organization_status_message_deletion_failed,
};

/**
 * The words of a reason; a reason this screen has no words for shows the general one, never the code itself.
 * @param reason a failure reason the api answered
 * @returns the words in the person's language
 */
const reasonWordsOf = (reason: typeof FailureReason.Type) =>
    Object.hasOwn(reasonWords, reason) ? reasonWords[reason]() : m.organization_failure_reason_unknown();

/**
 * An organization's Details: its status; its name is the heading. The status is a
 * badge, and a failed organization shows its reason beside the badge; the notice that the status may be out of date
 * sits under it. The status area is a live region, so a change of status is read out without the person moving.
 * @param props the organization and whether the page could not ask again and keeps the last
 * status it had
 * @returns the details section
 * @user-journey open-an-organization
 * @user-journey see-an-organization-s-status
 */
export function OrganizationDetails({
    organization,
    outOfDate,
}: {
    readonly organization: OrganizationAnswer;
    readonly outOfDate: boolean;
}) {
    const { failureReason } = organization;
    const message = Object.hasOwn(statusMessages, organization.status)
        ? statusMessages[organization.status]
        : undefined;
    return (
        <DetailsSection title={m.project_details_title()}>
            <DetailList>
                <Detail label={m.project_details_status()}>
                    <div role="status" className="flex flex-col gap-spacing-xs">
                        <span className="flex flex-wrap items-center gap-x-spacing-md gap-y-spacing-xs">
                            <OrganizationStatusBadge status={organization.status} />
                            {failureReason === undefined ? null : (
                                <span className="text-muted-foreground">
                                    {m.organization_failure_reason_label()}: {reasonWordsOf(failureReason)}
                                </span>
                            )}
                        </span>
                        {message === undefined ? null : (
                            <span className="text-sm text-muted-foreground">{message()}</span>
                        )}
                        {outOfDate ? (
                            <span className="flex items-center gap-spacing-xs text-sm text-muted-foreground">
                                <TriangleAlert aria-hidden="true" className="size-4 shrink-0" />
                                {m.organization_status_out_of_date()}
                            </span>
                        ) : null}
                    </div>
                </Detail>
            </DetailList>
        </DetailsSection>
    );
}
