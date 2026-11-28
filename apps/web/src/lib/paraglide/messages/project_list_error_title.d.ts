/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */
/** @typedef {{}} Project_List_Error_TitleInputs */
/**
* | output |
* | --- |
* | "The projects cannot be shown" |
*
* @param {Project_List_Error_TitleInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const project_list_error_title: ((inputs?: Project_List_Error_TitleInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Project_List_Error_TitleInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Project_List_Error_TitleInputs = {};
