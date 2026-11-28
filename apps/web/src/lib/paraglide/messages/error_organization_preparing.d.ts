/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */
/** @typedef {{}} Error_Organization_PreparingInputs */
/**
* | output |
* | --- |
* | "This organization is still being prepared, so it cannot be deleted yet. Try again once it is ready or has failed." |
*
* @param {Error_Organization_PreparingInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const error_organization_preparing: ((inputs?: Error_Organization_PreparingInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Error_Organization_PreparingInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Error_Organization_PreparingInputs = {};
