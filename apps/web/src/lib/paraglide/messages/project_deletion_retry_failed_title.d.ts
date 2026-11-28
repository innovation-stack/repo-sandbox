/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */
/** @typedef {{}} Project_Deletion_Retry_Failed_TitleInputs */
/**
* | output |
* | --- |
* | "The deletion cannot be retried" |
*
* @param {Project_Deletion_Retry_Failed_TitleInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const project_deletion_retry_failed_title: ((inputs?: Project_Deletion_Retry_Failed_TitleInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Project_Deletion_Retry_Failed_TitleInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Project_Deletion_Retry_Failed_TitleInputs = {};
