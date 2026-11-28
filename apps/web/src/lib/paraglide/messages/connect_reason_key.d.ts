/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */
/** @typedef {{}} Connect_Reason_KeyInputs */
/**
* | output |
* | --- |
* | "Enter the whole .pem file, from BEGIN to END." |
*
* @param {Connect_Reason_KeyInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const connect_reason_key: ((inputs?: Connect_Reason_KeyInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Connect_Reason_KeyInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Connect_Reason_KeyInputs = {};
