/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */
/** @typedef {{}} Organization_No_Projects_MessageInputs */
/**
* | output |
* | --- |
* | "This organization has no projects." |
*
* @param {Organization_No_Projects_MessageInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const organization_no_projects_message: ((inputs?: Organization_No_Projects_MessageInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Organization_No_Projects_MessageInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Organization_No_Projects_MessageInputs = {};
