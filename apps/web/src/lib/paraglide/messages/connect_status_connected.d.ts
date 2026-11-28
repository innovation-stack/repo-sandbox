/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */
/** @typedef {{}} Connect_Status_ConnectedInputs */
/**
* | output |
* | --- |
* | "Connected" |
*
* @param {Connect_Status_ConnectedInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const connect_status_connected: ((inputs?: Connect_Status_ConnectedInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Connect_Status_ConnectedInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Connect_Status_ConnectedInputs = {};
