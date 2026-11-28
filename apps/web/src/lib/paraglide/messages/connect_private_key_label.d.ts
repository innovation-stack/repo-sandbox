/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */
/** @typedef {{}} Connect_Private_Key_LabelInputs */
/**
* | output |
* | --- |
* | "Private key" |
*
* @param {Connect_Private_Key_LabelInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const connect_private_key_label: ((inputs?: Connect_Private_Key_LabelInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Connect_Private_Key_LabelInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Connect_Private_Key_LabelInputs = {};
