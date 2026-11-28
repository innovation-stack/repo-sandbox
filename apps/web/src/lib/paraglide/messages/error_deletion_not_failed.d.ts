/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */
/** @typedef {{}} Error_Deletion_Not_FailedInputs */
/**
* | output |
* | --- |
* | "This project's deletion has not failed, so there is nothing to retry." |
*
* @param {Error_Deletion_Not_FailedInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const error_deletion_not_failed: ((inputs?: Error_Deletion_Not_FailedInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Error_Deletion_Not_FailedInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Error_Deletion_Not_FailedInputs = {};
