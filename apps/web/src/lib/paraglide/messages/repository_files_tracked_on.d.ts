/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */
/** @typedef {{}} Repository_Files_Tracked_OnInputs */
/**
* | output |
* | --- |
* | "What git tracks on the default branch:" |
*
* @param {Repository_Files_Tracked_OnInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const repository_files_tracked_on: ((inputs?: Repository_Files_Tracked_OnInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Repository_Files_Tracked_OnInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Repository_Files_Tracked_OnInputs = {};
