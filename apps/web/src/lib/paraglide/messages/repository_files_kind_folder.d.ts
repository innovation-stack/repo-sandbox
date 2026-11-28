/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */
/** @typedef {{}} Repository_Files_Kind_FolderInputs */
/**
* | output |
* | --- |
* | "folder" |
*
* @param {Repository_Files_Kind_FolderInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const repository_files_kind_folder: ((inputs?: Repository_Files_Kind_FolderInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Repository_Files_Kind_FolderInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Repository_Files_Kind_FolderInputs = {};
