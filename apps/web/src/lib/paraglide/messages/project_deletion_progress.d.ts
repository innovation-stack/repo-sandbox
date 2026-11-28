/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */
/** @typedef {{}} Project_Deletion_ProgressInputs */
/**
* | output |
* | --- |
* | "The project is being deleted: its code host connection, its exclusions and its key are being removed. Nothing on this page can be changed. The project leaves..." |
*
* @param {Project_Deletion_ProgressInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const project_deletion_progress: ((inputs?: Project_Deletion_ProgressInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Project_Deletion_ProgressInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Project_Deletion_ProgressInputs = {};
