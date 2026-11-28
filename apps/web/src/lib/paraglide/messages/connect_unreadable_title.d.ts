/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */
/** @typedef {{}} Connect_Unreadable_TitleInputs */
/**
* | output |
* | --- |
* | "The code host cannot be shown" |
*
* @param {Connect_Unreadable_TitleInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const connect_unreadable_title: ((inputs?: Connect_Unreadable_TitleInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Connect_Unreadable_TitleInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Connect_Unreadable_TitleInputs = {};
