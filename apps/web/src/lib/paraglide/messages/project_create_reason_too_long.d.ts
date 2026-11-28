/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */
/** @typedef {{}} Project_Create_Reason_Too_LongInputs */
/**
* | output |
* | --- |
* | "Use 20 characters or fewer." |
*
* @param {Project_Create_Reason_Too_LongInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const project_create_reason_too_long: ((inputs?: Project_Create_Reason_Too_LongInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Project_Create_Reason_Too_LongInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Project_Create_Reason_Too_LongInputs = {};
