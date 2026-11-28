/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */
/** @typedef {{}} Project_Delete_Failed_TitleInputs */
/**
* | output |
* | --- |
* | "The project cannot be deleted" |
*
* @param {Project_Delete_Failed_TitleInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const project_delete_failed_title: ((inputs?: Project_Delete_Failed_TitleInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Project_Delete_Failed_TitleInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Project_Delete_Failed_TitleInputs = {};
