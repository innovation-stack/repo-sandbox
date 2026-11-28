/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */
/** @typedef {{}} Organization_List_Empty_TitleInputs */
/**
* | output |
* | --- |
* | "No organizations yet" |
*
* @param {Organization_List_Empty_TitleInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const organization_list_empty_title: ((inputs?: Organization_List_Empty_TitleInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Organization_List_Empty_TitleInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Organization_List_Empty_TitleInputs = {};
