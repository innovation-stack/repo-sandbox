/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */
/** @typedef {{}} Organization_Failure_Reason_TimeoutInputs */
/**
* | output |
* | --- |
* | "It took longer than allowed, so it was stopped" |
*
* @param {Organization_Failure_Reason_TimeoutInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const organization_failure_reason_timeout: ((inputs?: Organization_Failure_Reason_TimeoutInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Organization_Failure_Reason_TimeoutInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Organization_Failure_Reason_TimeoutInputs = {};
