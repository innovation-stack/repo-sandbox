/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */
/** @typedef {{}} Error_Storage_UnavailableInputs */
/**
* | output |
* | --- |
* | "Something went wrong on our side. Try again." |
*
* @param {Error_Storage_UnavailableInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const error_storage_unavailable: ((inputs?: Error_Storage_UnavailableInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Error_Storage_UnavailableInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Error_Storage_UnavailableInputs = {};
