/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */
/** @typedef {{}} Repository_Files_Cut_Short_TitleInputs */
/**
* | output |
* | --- |
* | "GitHub cut this folder short" |
*
* @param {Repository_Files_Cut_Short_TitleInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const repository_files_cut_short_title: ((inputs?: Repository_Files_Cut_Short_TitleInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Repository_Files_Cut_Short_TitleInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Repository_Files_Cut_Short_TitleInputs = {};
