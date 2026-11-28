/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */
/** @typedef {{}} Connect_Key_KeptInputs */
/**
* | output |
* | --- |
* | "Kept in your organization's secret store, never shown" |
*
* @param {Connect_Key_KeptInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const connect_key_kept: ((inputs?: Connect_Key_KeptInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Connect_Key_KeptInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Connect_Key_KeptInputs = {};
