/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */
/** @typedef {{}} Project_Create_Rule_CharactersInputs */
/**
* | output |
* | --- |
* | "Letters, digits and spaces only" |
*
* @param {Project_Create_Rule_CharactersInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const project_create_rule_characters: ((inputs?: Project_Create_Rule_CharactersInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Project_Create_Rule_CharactersInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Project_Create_Rule_CharactersInputs = {};
