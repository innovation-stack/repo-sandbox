/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */
/** @typedef {{}} Navigation_LabelInputs */
/**
* | output |
* | --- |
* | "Navigation" |
*
* @param {Navigation_LabelInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const navigation_label: ((inputs?: Navigation_LabelInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Navigation_LabelInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Navigation_LabelInputs = {};
