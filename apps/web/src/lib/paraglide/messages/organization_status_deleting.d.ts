/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */
/** @typedef {{}} Organization_Status_DeletingInputs */
/**
* | output |
* | --- |
* | "Deleting" |
*
* @param {Organization_Status_DeletingInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const organization_status_deleting: ((inputs?: Organization_Status_DeletingInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Organization_Status_DeletingInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Organization_Status_DeletingInputs = {};
