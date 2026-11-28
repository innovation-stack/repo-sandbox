/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */
/** @typedef {{}} Repositories_ChooseInputs */
/**
* | output |
* | --- |
* | "Choose repositories" |
*
* @param {Repositories_ChooseInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const repositories_choose: ((inputs?: Repositories_ChooseInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Repositories_ChooseInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Repositories_ChooseInputs = {};
