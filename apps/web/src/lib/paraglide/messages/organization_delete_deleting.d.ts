/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */
/** @typedef {{}} Organization_Delete_DeletingInputs */
/**
* | output |
* | --- |
* | "Deleting" |
*
* @param {Organization_Delete_DeletingInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const organization_delete_deleting: ((inputs?: Organization_Delete_DeletingInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Organization_Delete_DeletingInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Organization_Delete_DeletingInputs = {};
