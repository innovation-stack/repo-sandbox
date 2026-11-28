/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */
/** @typedef {{}} Organization_Delete_Type_LabelInputs */
/**
* | output |
* | --- |
* | "Type the organization name to confirm" |
*
* @param {Organization_Delete_Type_LabelInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const organization_delete_type_label: ((inputs?: Organization_Delete_Type_LabelInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Organization_Delete_Type_LabelInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Organization_Delete_Type_LabelInputs = {};
