/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */
/** @typedef {{}} Exclusions_HintInputs */
/**
* | output |
* | --- |
* | "Excluded files and folders stay out of the analysis. Press X to exclude or include the line you are on." |
*
* @param {Exclusions_HintInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const exclusions_hint: ((inputs?: Exclusions_HintInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Exclusions_HintInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Exclusions_HintInputs = {};
