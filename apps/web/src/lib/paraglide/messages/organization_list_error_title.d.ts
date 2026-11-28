/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */
/** @typedef {{}} Organization_List_Error_TitleInputs */
/**
* | output |
* | --- |
* | "The organizations cannot be shown" |
*
* @param {Organization_List_Error_TitleInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const organization_list_error_title: ((inputs?: Organization_List_Error_TitleInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Organization_List_Error_TitleInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Organization_List_Error_TitleInputs = {};
