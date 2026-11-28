/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */
/** @typedef {{}} Connect_Reason_DigitsInputs */
/**
* | output |
* | --- |
* | "Enter digits only." |
*
* @param {Connect_Reason_DigitsInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const connect_reason_digits: ((inputs?: Connect_Reason_DigitsInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Connect_Reason_DigitsInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Connect_Reason_DigitsInputs = {};
