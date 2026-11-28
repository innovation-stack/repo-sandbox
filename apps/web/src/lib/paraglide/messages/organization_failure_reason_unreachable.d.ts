/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */
/** @typedef {{}} Organization_Failure_Reason_UnreachableInputs */
/**
* | output |
* | --- |
* | "The cloud could not be reached" |
*
* @param {Organization_Failure_Reason_UnreachableInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const organization_failure_reason_unreachable: ((inputs?: Organization_Failure_Reason_UnreachableInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Organization_Failure_Reason_UnreachableInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Organization_Failure_Reason_UnreachableInputs = {};
