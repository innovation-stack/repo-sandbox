/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */
/** @typedef {{}} Exclusions_State_ExcludedInputs */
/**
* | output |
* | --- |
* | "excluded" |
*
* @param {Exclusions_State_ExcludedInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const exclusions_state_excluded: ((inputs?: Exclusions_State_ExcludedInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Exclusions_State_ExcludedInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Exclusions_State_ExcludedInputs = {};
