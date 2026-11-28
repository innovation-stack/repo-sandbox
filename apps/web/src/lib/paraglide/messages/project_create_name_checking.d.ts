/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */
/** @typedef {{}} Project_Create_Name_CheckingInputs */
/**
* | output |
* | --- |
* | "Checking whether the name is free" |
*
* @param {Project_Create_Name_CheckingInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const project_create_name_checking: ((inputs?: Project_Create_Name_CheckingInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Project_Create_Name_CheckingInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Project_Create_Name_CheckingInputs = {};
