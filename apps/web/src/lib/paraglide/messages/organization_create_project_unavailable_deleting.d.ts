/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */
/** @typedef {{}} Organization_Create_Project_Unavailable_DeletingInputs */
/**
* | output |
* | --- |
* | "Projects cannot be created while the organization is being deleted or its deletion failed." |
*
* @param {Organization_Create_Project_Unavailable_DeletingInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const organization_create_project_unavailable_deleting: ((inputs?: Organization_Create_Project_Unavailable_DeletingInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Organization_Create_Project_Unavailable_DeletingInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Organization_Create_Project_Unavailable_DeletingInputs = {};
