/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */
/** @typedef {{}} Project_Create_Rule_LengthInputs */
/**
* | output |
* | --- |
* | "1 to 20 characters" |
*
* @param {Project_Create_Rule_LengthInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const project_create_rule_length: ((inputs?: Project_Create_Rule_LengthInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Project_Create_Rule_LengthInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Project_Create_Rule_LengthInputs = {};
