/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */
/** @typedef {{}} Organization_Failure_Reason_LabelInputs */
/**
* | output |
* | --- |
* | "Reason" |
*
* @param {Organization_Failure_Reason_LabelInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const organization_failure_reason_label: ((inputs?: Organization_Failure_Reason_LabelInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Organization_Failure_Reason_LabelInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Organization_Failure_Reason_LabelInputs = {};
