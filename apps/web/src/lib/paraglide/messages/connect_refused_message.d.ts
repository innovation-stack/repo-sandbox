/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */
/** @typedef {{}} Connect_Refused_MessageInputs */
/**
* | output |
* | --- |
* | "GitHub did not accept the App id, the installation id or the private key, or the App lacks read-only access to the code. Nothing was kept." |
*
* @param {Connect_Refused_MessageInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const connect_refused_message: ((inputs?: Connect_Refused_MessageInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Connect_Refused_MessageInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Connect_Refused_MessageInputs = {};
