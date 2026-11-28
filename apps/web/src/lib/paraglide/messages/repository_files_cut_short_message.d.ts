/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */
/** @typedef {{}} Repository_Files_Cut_Short_MessageInputs */
/**
* | output |
* | --- |
* | "GitHub could not list all of it, so none of it is shown rather than a part. Trying again can help." |
*
* @param {Repository_Files_Cut_Short_MessageInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const repository_files_cut_short_message: ((inputs?: Repository_Files_Cut_Short_MessageInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Repository_Files_Cut_Short_MessageInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Repository_Files_Cut_Short_MessageInputs = {};
