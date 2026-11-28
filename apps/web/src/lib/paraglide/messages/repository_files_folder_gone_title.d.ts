/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */
/** @typedef {{}} Repository_Files_Folder_Gone_TitleInputs */
/**
* | output |
* | --- |
* | "This folder is no longer on the default branch" |
*
* @param {Repository_Files_Folder_Gone_TitleInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const repository_files_folder_gone_title: ((inputs?: Repository_Files_Folder_Gone_TitleInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Repository_Files_Folder_Gone_TitleInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Repository_Files_Folder_Gone_TitleInputs = {};
