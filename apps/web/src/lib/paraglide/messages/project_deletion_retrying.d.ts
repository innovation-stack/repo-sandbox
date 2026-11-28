/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */
/** @typedef {{}} Project_Deletion_RetryingInputs */
/**
* | output |
* | --- |
* | "Retrying" |
*
* @param {Project_Deletion_RetryingInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const project_deletion_retrying: ((inputs?: Project_Deletion_RetryingInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Project_Deletion_RetryingInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Project_Deletion_RetryingInputs = {};
