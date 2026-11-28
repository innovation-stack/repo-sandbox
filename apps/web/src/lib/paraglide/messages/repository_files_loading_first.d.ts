/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */
/** @typedef {{}} Repository_Files_Loading_FirstInputs */
/**
* | output |
* | --- |
* | "Loading the first level" |
*
* @param {Repository_Files_Loading_FirstInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const repository_files_loading_first: ((inputs?: Repository_Files_Loading_FirstInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Repository_Files_Loading_FirstInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Repository_Files_Loading_FirstInputs = {};
