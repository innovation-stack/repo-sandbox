/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */
/** @typedef {{}} Connect_Waiting_TitleInputs */
/**
* | output |
* | --- |
* | "Your organization is still being prepared" |
*
* @param {Connect_Waiting_TitleInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const connect_waiting_title: ((inputs?: Connect_Waiting_TitleInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Connect_Waiting_TitleInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Connect_Waiting_TitleInputs = {};
