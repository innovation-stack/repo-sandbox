/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */
/** @typedef {{}} Connect_Rule_DigitsInputs */
/**
* | output |
* | --- |
* | "Digits only" |
*
* @param {Connect_Rule_DigitsInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const connect_rule_digits: ((inputs?: Connect_Rule_DigitsInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Connect_Rule_DigitsInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Connect_Rule_DigitsInputs = {};
