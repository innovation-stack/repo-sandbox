/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */
/** @typedef {{}} Organization_Delete_CancelInputs */
/**
* | output |
* | --- |
* | "Cancel" |
*
* @param {Organization_Delete_CancelInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const organization_delete_cancel: ((inputs?: Organization_Delete_CancelInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Organization_Delete_CancelInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Organization_Delete_CancelInputs = {};
