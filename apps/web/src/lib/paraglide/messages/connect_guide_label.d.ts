/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */
/** @typedef {{}} Connect_Guide_LabelInputs */
/**
* | output |
* | --- |
* | "Learn more: how to create a GitHub App, on GitHub's documentation (opens in a new tab)" |
*
* @param {Connect_Guide_LabelInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const connect_guide_label: ((inputs?: Connect_Guide_LabelInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Connect_Guide_LabelInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Connect_Guide_LabelInputs = {};
