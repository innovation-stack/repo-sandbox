/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */
/** @typedef {{}} Error_Project_DeletingInputs */
/**
* | output |
* | --- |
* | "This project is being deleted or its deletion failed, so it cannot be changed." |
*
* @param {Error_Project_DeletingInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const error_project_deleting: ((inputs?: Error_Project_DeletingInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Error_Project_DeletingInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Error_Project_DeletingInputs = {};
