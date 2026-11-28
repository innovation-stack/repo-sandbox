/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */
/** @typedef {{}} Repository_Files_Gone_MessageInputs */
/**
* | output |
* | --- |
* | "The installation no longer includes this repository. Add it on GitHub again, then open it again here." |
*
* @param {Repository_Files_Gone_MessageInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const repository_files_gone_message: ((inputs?: Repository_Files_Gone_MessageInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Repository_Files_Gone_MessageInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Repository_Files_Gone_MessageInputs = {};
