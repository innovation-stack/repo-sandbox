/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */
/** @typedef {{}} Connect_Empty_MessageInputs */
/**
* | output |
* | --- |
* | "Connect this project to GitHub so RepoSandbox can reach the code you want analysed." |
*
* @param {Connect_Empty_MessageInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const connect_empty_message: ((inputs?: Connect_Empty_MessageInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Connect_Empty_MessageInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Connect_Empty_MessageInputs = {};
