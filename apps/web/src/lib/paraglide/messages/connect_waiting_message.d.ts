/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */
/** @typedef {{}} Connect_Waiting_MessageInputs */
/**
* | output |
* | --- |
* | "You can connect GitHub as soon as it is ready. This page updates by itself." |
*
* @param {Connect_Waiting_MessageInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const connect_waiting_message: ((inputs?: Connect_Waiting_MessageInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Connect_Waiting_MessageInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Connect_Waiting_MessageInputs = {};
