/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */
/** @typedef {{}} Exclusions_State_PartialInputs */
/**
* | output |
* | --- |
* | "partly excluded" |
*
* @param {Exclusions_State_PartialInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const exclusions_state_partial: ((inputs?: Exclusions_State_PartialInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Exclusions_State_PartialInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Exclusions_State_PartialInputs = {};
