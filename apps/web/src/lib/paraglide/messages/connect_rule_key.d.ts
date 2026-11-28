/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */
/** @typedef {{}} Connect_Rule_KeyInputs */
/**
* | output |
* | --- |
* | "A complete private key, the whole .pem file" |
*
* @param {Connect_Rule_KeyInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const connect_rule_key: ((inputs?: Connect_Rule_KeyInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Connect_Rule_KeyInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Connect_Rule_KeyInputs = {};
