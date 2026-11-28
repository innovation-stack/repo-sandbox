/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */
/** @typedef {{}} Organization_List_LoadingInputs */
/**
* | output |
* | --- |
* | "Loading the organizations" |
*
* @param {Organization_List_LoadingInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const organization_list_loading: ((inputs?: Organization_List_LoadingInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Organization_List_LoadingInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Organization_List_LoadingInputs = {};
