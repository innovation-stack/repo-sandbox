/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */
/** @typedef {{}} Projects_NameInputs */
/**
* | output |
* | --- |
* | "Projects" |
*
* @param {Projects_NameInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const projects_name: ((inputs?: Projects_NameInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Projects_NameInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Projects_NameInputs = {};
