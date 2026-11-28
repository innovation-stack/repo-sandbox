/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */
/** @typedef {{}} Organization_Failure_Reason_Quota_ExceededInputs */
/**
* | output |
* | --- |
* | "The cloud account reached a limit" |
*
* @param {Organization_Failure_Reason_Quota_ExceededInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const organization_failure_reason_quota_exceeded: ((inputs?: Organization_Failure_Reason_Quota_ExceededInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Organization_Failure_Reason_Quota_ExceededInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Organization_Failure_Reason_Quota_ExceededInputs = {};
