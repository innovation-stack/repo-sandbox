/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */
/** @typedef {{}} Organization_Status_Deletion_FailedInputs */
/**
* | output |
* | --- |
* | "Deletion failed" |
*
* @param {Organization_Status_Deletion_FailedInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const organization_status_deletion_failed: ((inputs?: Organization_Status_Deletion_FailedInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Organization_Status_Deletion_FailedInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Organization_Status_Deletion_FailedInputs = {};
