/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */
/** @typedef {{}} Project_Deletion_RetryInputs */
/**
* | output |
* | --- |
* | "Retry" |
*
* @param {Project_Deletion_RetryInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const project_deletion_retry: ((inputs?: Project_Deletion_RetryInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Project_Deletion_RetryInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Project_Deletion_RetryInputs = {};
