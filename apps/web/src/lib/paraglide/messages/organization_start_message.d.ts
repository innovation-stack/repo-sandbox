/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */
/** @typedef {{}} Organization_Start_MessageInputs */
/**
* | output |
* | --- |
* | "Give the customer's organization a name, and it opens at its own address." |
*
* @param {Organization_Start_MessageInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const organization_start_message: ((inputs?: Organization_Start_MessageInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Organization_Start_MessageInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Organization_Start_MessageInputs = {};
