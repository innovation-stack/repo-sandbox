/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */
/** @typedef {{}} Organization_Failure_Reason_Configuration_MissingInputs */
/**
* | output |
* | --- |
* | "This organization has no limits set, so it cannot be prepared. Delete it and create it again, and contact the RepoSandbox team if it fails again" |
*
* @param {Organization_Failure_Reason_Configuration_MissingInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const organization_failure_reason_configuration_missing: ((inputs?: Organization_Failure_Reason_Configuration_MissingInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Organization_Failure_Reason_Configuration_MissingInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Organization_Failure_Reason_Configuration_MissingInputs = {};
