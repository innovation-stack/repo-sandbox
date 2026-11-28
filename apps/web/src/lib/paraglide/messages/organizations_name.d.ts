/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */
/** @typedef {{}} Organizations_NameInputs */
/**
* | output |
* | --- |
* | "Organizations" |
*
* @param {Organizations_NameInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const organizations_name: ((inputs?: Organizations_NameInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Organizations_NameInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Organizations_NameInputs = {};
