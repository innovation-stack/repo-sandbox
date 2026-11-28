/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */
/** @typedef {{}} Error_Code_Host_Already_ConnectedInputs */
/**
* | output |
* | --- |
* | "This project is already connected to GitHub." |
*
* @param {Error_Code_Host_Already_ConnectedInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const error_code_host_already_connected: ((inputs?: Error_Code_Host_Already_ConnectedInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Error_Code_Host_Already_ConnectedInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Error_Code_Host_Already_ConnectedInputs = {};
