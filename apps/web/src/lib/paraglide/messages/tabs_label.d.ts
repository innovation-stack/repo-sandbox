/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */
/** @typedef {{}} Tabs_LabelInputs */
/**
* | output |
* | --- |
* | "Open tabs" |
*
* @param {Tabs_LabelInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const tabs_label: ((inputs?: Tabs_LabelInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Tabs_LabelInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Tabs_LabelInputs = {};
