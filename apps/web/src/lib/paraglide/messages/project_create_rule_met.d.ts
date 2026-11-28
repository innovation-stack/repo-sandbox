/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */
/** @typedef {{}} Project_Create_Rule_MetInputs */
/**
* | output |
* | --- |
* | "Met" |
*
* @param {Project_Create_Rule_MetInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const project_create_rule_met: ((inputs?: Project_Create_Rule_MetInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Project_Create_Rule_MetInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Project_Create_Rule_MetInputs = {};
