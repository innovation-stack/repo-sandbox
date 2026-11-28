/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */
/** @typedef {{}} Project_Delete_Type_LabelInputs */
/**
* | output |
* | --- |
* | "Type the project name to confirm" |
*
* @param {Project_Delete_Type_LabelInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const project_delete_type_label: ((inputs?: Project_Delete_Type_LabelInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Project_Delete_Type_LabelInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Project_Delete_Type_LabelInputs = {};
