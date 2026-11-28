/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */
/** @typedef {{}} Organization_Create_Final_NoticeInputs */
/**
* | output |
* | --- |
* | "The name and its address cannot be changed later." |
*
* @param {Organization_Create_Final_NoticeInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const organization_create_final_notice: ((inputs?: Organization_Create_Final_NoticeInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Organization_Create_Final_NoticeInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Organization_Create_Final_NoticeInputs = {};
