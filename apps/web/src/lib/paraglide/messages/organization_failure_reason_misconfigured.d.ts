/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */
/** @typedef {{}} Organization_Failure_Reason_MisconfiguredInputs */
/**
* | output |
* | --- |
* | "The cloud account is not set up as needed" |
*
* @param {Organization_Failure_Reason_MisconfiguredInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const organization_failure_reason_misconfigured: ((inputs?: Organization_Failure_Reason_MisconfiguredInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Organization_Failure_Reason_MisconfiguredInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Organization_Failure_Reason_MisconfiguredInputs = {};
