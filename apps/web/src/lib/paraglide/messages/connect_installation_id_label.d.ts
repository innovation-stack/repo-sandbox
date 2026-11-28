/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */
/** @typedef {{}} Connect_Installation_Id_LabelInputs */
/**
* | output |
* | --- |
* | "Installation id" |
*
* @param {Connect_Installation_Id_LabelInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const connect_installation_id_label: ((inputs?: Connect_Installation_Id_LabelInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Connect_Installation_Id_LabelInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Connect_Installation_Id_LabelInputs = {};
