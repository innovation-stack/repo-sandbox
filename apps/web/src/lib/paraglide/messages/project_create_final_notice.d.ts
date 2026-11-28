/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */
/** @typedef {{}} Project_Create_Final_NoticeInputs */
/**
* | output |
* | --- |
* | "A name cannot be changed later. To correct it, delete the project and create it again." |
*
* @param {Project_Create_Final_NoticeInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const project_create_final_notice: ((inputs?: Project_Create_Final_NoticeInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Project_Create_Final_NoticeInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Project_Create_Final_NoticeInputs = {};
