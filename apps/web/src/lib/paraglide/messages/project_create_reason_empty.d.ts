/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */
/** @typedef {{}} Project_Create_Reason_EmptyInputs */
/**
* | output |
* | --- |
* | "Enter a name." |
*
* @param {Project_Create_Reason_EmptyInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const project_create_reason_empty: ((inputs?: Project_Create_Reason_EmptyInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Project_Create_Reason_EmptyInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Project_Create_Reason_EmptyInputs = {};
