/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */
/** @typedef {{}} Repositories_Choice_IntroInputs */
/**
* | output |
* | --- |
* | "Tick the repositories RepoSandbox analyses. Your choice stays while you search and move between pages, and nothing changes until you save." |
*
* @param {Repositories_Choice_IntroInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const repositories_choice_intro: ((inputs?: Repositories_Choice_IntroInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Repositories_Choice_IntroInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Repositories_Choice_IntroInputs = {};
