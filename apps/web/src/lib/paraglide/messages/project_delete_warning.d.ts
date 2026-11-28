/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */
/** @typedef {{}} Project_Delete_WarningInputs */
/**
* | output |
* | --- |
* | "This cannot be undone. The name can be used for a new project afterwards." |
*
* @param {Project_Delete_WarningInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const project_delete_warning: ((inputs?: Project_Delete_WarningInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Project_Delete_WarningInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Project_Delete_WarningInputs = {};
