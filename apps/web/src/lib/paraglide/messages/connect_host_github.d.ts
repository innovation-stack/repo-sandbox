/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */
/** @typedef {{}} Connect_Host_GithubInputs */
/**
* | output |
* | --- |
* | "GitHub" |
*
* @param {Connect_Host_GithubInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const connect_host_github: ((inputs?: Connect_Host_GithubInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Connect_Host_GithubInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Connect_Host_GithubInputs = {};
