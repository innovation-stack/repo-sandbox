/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */
/** @typedef {{}} Project_Create_Name_UsedInputs */
/**
* | output |
* | --- |
* | "Already used" |
*
* @param {Project_Create_Name_UsedInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const project_create_name_used: ((inputs?: Project_Create_Name_UsedInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Project_Create_Name_UsedInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Project_Create_Name_UsedInputs = {};
