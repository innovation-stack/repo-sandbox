/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */
/** @typedef {{}} Repository_Files_Loading_FolderInputs */
/**
* | output |
* | --- |
* | "Loading the folder" |
*
* @param {Repository_Files_Loading_FolderInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const repository_files_loading_folder: ((inputs?: Repository_Files_Loading_FolderInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Repository_Files_Loading_FolderInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Repository_Files_Loading_FolderInputs = {};
