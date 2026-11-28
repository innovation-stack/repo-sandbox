/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */
/** @typedef {{}} Project_Create_Reason_SpacesInputs */
/**
* | output |
* | --- |
* | "Remove the spaces at the start and at the end." |
*
* @param {Project_Create_Reason_SpacesInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const project_create_reason_spaces: ((inputs?: Project_Create_Reason_SpacesInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Project_Create_Reason_SpacesInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Project_Create_Reason_SpacesInputs = {};
