/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */
/** @typedef {{}} Organization_Failure_Reason_ForbiddenInputs */
/**
* | output |
* | --- |
* | "The cloud does not allow what is needed" |
*
* @param {Organization_Failure_Reason_ForbiddenInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const organization_failure_reason_forbidden: ((inputs?: Organization_Failure_Reason_ForbiddenInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Organization_Failure_Reason_ForbiddenInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Organization_Failure_Reason_ForbiddenInputs = {};
