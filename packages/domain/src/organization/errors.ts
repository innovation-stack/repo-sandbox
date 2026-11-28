import { Schema } from "effect";
import { FailureReason, OrganizationStatus } from "./model";

/** The name holds no letter or digit of the Latin alphabet, so no address name can be made from it. */
export class OrganizationNameNeedsLettersOrDigits extends Schema.TaggedError<OrganizationNameNeedsLettersOrDigits>()(
    "OrganizationNameNeedsLettersOrDigits",
    {},
) {}

/** The address name the name makes is a word the product itself uses. */
export class OrganizationSlugReserved extends Schema.TaggedError<OrganizationSlugReserved>()(
    "OrganizationSlugReserved",
    {},
) {}

/** Another organization already has the name, whatever its letter case, so no organization is created. */
export class OrganizationNameAlreadyUsed extends Schema.TaggedError<OrganizationNameAlreadyUsed>()(
    "OrganizationNameAlreadyUsed",
    {},
) {}

/** Two organizations made at once took the same address name: the second is refused whole and asks for the next one. */
export class OrganizationAddressNameRaced extends Schema.TaggedError<OrganizationAddressNameRaced>()(
    "OrganizationAddressNameRaced",
    {},
) {}

/** No organization has the address name: it names none, or is not an address name at all. */
export class OrganizationNotFound extends Schema.TaggedError<OrganizationNotFound>()("OrganizationNotFound", {}) {}

/** The organization still has projects, so it is not deleted: a person deletes each project first. */
export class OrganizationHasProjects extends Schema.TaggedError<OrganizationHasProjects>()(
    "OrganizationHasProjects",
    {},
) {}

/** The organization is still preparing, so it is not deleted: its preparation would go on for an organization that is gone. */
export class OrganizationStillPreparing extends Schema.TaggedError<OrganizationStillPreparing>()(
    "OrganizationStillPreparing",
    {},
) {}

/** The organization takes no project in its status: it is preparing, or its removal has started or failed. */
export class OrganizationNotTakingProjects extends Schema.TaggedError<OrganizationNotTakingProjects>()(
    "OrganizationNotTakingProjects",
    { status: OrganizationStatus },
) {}

/** The reason given for a failure is none of the eight a failure may have, so nothing moves and no reason is kept. */
export class OrganizationFailureReasonRefused extends Schema.TaggedError<OrganizationFailureReasonRefused>()(
    "OrganizationFailureReasonRefused",
    {},
) {}

/** The status asked for does not follow the organization's: only a preparing organization moves on, to ready or failed. */
export class OrganizationStatusMoveRefused extends Schema.TaggedError<OrganizationStatusMoveRefused>()(
    "OrganizationStatusMoveRefused",
    {},
) {}

/** A provider could not prepare an organization's cloud resource; it carries the reason and nothing else, since anything more may hold customer data. */
export class ProvisioningFailed extends Schema.TaggedError<ProvisioningFailed>()("ProvisioningFailed", {
    reason: FailureReason,
}) {}

/** Another provisioner holds the lock, so this one prepares nothing and stops. */
export class ProvisionerAlreadyRunning extends Schema.TaggedError<ProvisionerAlreadyRunning>()(
    "ProvisionerAlreadyRunning",
    {},
) {}

/** The organization has no configuration, so nothing that needs its limits goes on and nothing is left half-done. */
export class OrganizationConfigurationMissing extends Schema.TaggedError<OrganizationConfigurationMissing>()(
    "OrganizationConfigurationMissing",
    {},
) {}

/** The organization's configuration is kept but holds something a configuration may not, so it is not used. */
export class OrganizationConfigurationUnreadable extends Schema.TaggedError<OrganizationConfigurationUnreadable>()(
    "OrganizationConfigurationUnreadable",
    {},
) {}
