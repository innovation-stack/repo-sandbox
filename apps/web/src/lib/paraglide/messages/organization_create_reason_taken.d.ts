/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */
/** @typedef {{}} Organization_Create_Reason_TakenInputs */
/**
* | output |
* | --- |
* | "An organization with this name already exists. Choose another name." |
*
* @param {Organization_Create_Reason_TakenInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const organization_create_reason_taken: ((inputs?: Organization_Create_Reason_TakenInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Organization_Create_Reason_TakenInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Organization_Create_Reason_TakenInputs = {};
