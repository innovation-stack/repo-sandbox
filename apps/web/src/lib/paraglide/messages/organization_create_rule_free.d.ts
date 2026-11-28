/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */
/** @typedef {{}} Organization_Create_Rule_FreeInputs */
/**
* | output |
* | --- |
* | "Not used by another organization" |
*
* @param {Organization_Create_Rule_FreeInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const organization_create_rule_free: ((inputs?: Organization_Create_Rule_FreeInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Organization_Create_Rule_FreeInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Organization_Create_Rule_FreeInputs = {};
