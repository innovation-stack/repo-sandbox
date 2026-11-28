/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */
/** @typedef {{}} Connect_Busy_TitleInputs */
/**
* | output |
* | --- |
* | "Connecting did not work" |
*
* @param {Connect_Busy_TitleInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const connect_busy_title: ((inputs?: Connect_Busy_TitleInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Connect_Busy_TitleInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Connect_Busy_TitleInputs = {};
