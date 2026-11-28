/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */
/** @typedef {{}} Organization_Create_Project_Unavailable_PreparingInputs */
/**
* | output |
* | --- |
* | "Projects can be created once the organization is ready." |
*
* @param {Organization_Create_Project_Unavailable_PreparingInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const organization_create_project_unavailable_preparing: ((inputs?: Organization_Create_Project_Unavailable_PreparingInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Organization_Create_Project_Unavailable_PreparingInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Organization_Create_Project_Unavailable_PreparingInputs = {};
