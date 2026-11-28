/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */
/** @typedef {{}} Repository_Files_Error_TitleInputs */
/**
* | output |
* | --- |
* | "The files cannot be shown" |
*
* @param {Repository_Files_Error_TitleInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const repository_files_error_title: ((inputs?: Repository_Files_Error_TitleInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Repository_Files_Error_TitleInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Repository_Files_Error_TitleInputs = {};
