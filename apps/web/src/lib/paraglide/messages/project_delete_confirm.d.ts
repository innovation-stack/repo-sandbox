/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */
/** @typedef {{}} Project_Delete_ConfirmInputs */
/**
* | output |
* | --- |
* | "Delete project" |
*
* @param {Project_Delete_ConfirmInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const project_delete_confirm: ((inputs?: Project_Delete_ConfirmInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Project_Delete_ConfirmInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Project_Delete_ConfirmInputs = {};
