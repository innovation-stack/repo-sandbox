/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */
/** @typedef {{}} Connect_Busy_MessageInputs */
/**
* | output |
* | --- |
* | "Something went wrong on our side. Try again in a minute. Nothing was kept." |
*
* @param {Connect_Busy_MessageInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const connect_busy_message: ((inputs?: Connect_Busy_MessageInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Connect_Busy_MessageInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Connect_Busy_MessageInputs = {};
