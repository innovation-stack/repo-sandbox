/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */
/** @typedef {{}} Project_Status_Deletion_FailedInputs */
/**
* | output |
* | --- |
* | "Deletion failed" |
*
* @param {Project_Status_Deletion_FailedInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const project_status_deletion_failed: ((inputs?: Project_Status_Deletion_FailedInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Project_Status_Deletion_FailedInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Project_Status_Deletion_FailedInputs = {};
