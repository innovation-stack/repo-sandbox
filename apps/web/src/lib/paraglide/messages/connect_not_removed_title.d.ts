/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */
/** @typedef {{}} Connect_Not_Removed_TitleInputs */
/**
* | output |
* | --- |
* | "The private key may still be kept" |
*
* @param {Connect_Not_Removed_TitleInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const connect_not_removed_title: ((inputs?: Connect_Not_Removed_TitleInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Connect_Not_Removed_TitleInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Connect_Not_Removed_TitleInputs = {};
