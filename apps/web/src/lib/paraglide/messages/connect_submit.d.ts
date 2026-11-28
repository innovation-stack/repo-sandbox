/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */
/** @typedef {{}} Connect_SubmitInputs */
/**
* | output |
* | --- |
* | "Connect to GitHub" |
*
* @param {Connect_SubmitInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const connect_submit: ((inputs?: Connect_SubmitInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Connect_SubmitInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Connect_SubmitInputs = {};
