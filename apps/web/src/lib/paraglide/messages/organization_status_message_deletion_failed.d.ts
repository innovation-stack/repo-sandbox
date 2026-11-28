/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */
/** @typedef {{}} Organization_Status_Message_Deletion_FailedInputs */
/**
* | output |
* | --- |
* | "This organization could not be removed. Delete it again to try again." |
*
* @param {Organization_Status_Message_Deletion_FailedInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const organization_status_message_deletion_failed: ((inputs?: Organization_Status_Message_Deletion_FailedInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Organization_Status_Message_Deletion_FailedInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Organization_Status_Message_Deletion_FailedInputs = {};
