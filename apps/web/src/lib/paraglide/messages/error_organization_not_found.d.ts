/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */
/** @typedef {{}} Error_Organization_Not_FoundInputs */
/**
* | output |
* | --- |
* | "This organization does not exist or is gone. Go back to open another." |
*
* @param {Error_Organization_Not_FoundInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const error_organization_not_found: ((inputs?: Error_Organization_Not_FoundInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Error_Organization_Not_FoundInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Error_Organization_Not_FoundInputs = {};
