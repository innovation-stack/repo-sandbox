/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */
/** @typedef {{}} Error_Project_Not_FoundInputs */
/**
* | output |
* | --- |
* | "This project does not exist or is gone. Go back to the project list to open another." |
*
* @param {Error_Project_Not_FoundInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const error_project_not_found: ((inputs?: Error_Project_Not_FoundInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Error_Project_Not_FoundInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Error_Project_Not_FoundInputs = {};
