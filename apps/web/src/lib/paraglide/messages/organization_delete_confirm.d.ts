/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */
/** @typedef {{}} Organization_Delete_ConfirmInputs */
/**
* | output |
* | --- |
* | "Delete organization" |
*
* @param {Organization_Delete_ConfirmInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const organization_delete_confirm: ((inputs?: Organization_Delete_ConfirmInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Organization_Delete_ConfirmInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Organization_Delete_ConfirmInputs = {};
