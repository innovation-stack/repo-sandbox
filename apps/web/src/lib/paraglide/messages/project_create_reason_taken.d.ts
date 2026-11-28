/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */
/** @typedef {{}} Project_Create_Reason_TakenInputs */
/**
* | output |
* | --- |
* | "A project with this name already exists. Choose another name." |
*
* @param {Project_Create_Reason_TakenInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const project_create_reason_taken: ((inputs?: Project_Create_Reason_TakenInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Project_Create_Reason_TakenInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Project_Create_Reason_TakenInputs = {};
