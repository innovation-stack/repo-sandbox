/* eslint-disable */
import { getLocale, experimentalStaticLocale } from '../runtime.js';

/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */

/** @typedef {{ count: NonNullable<unknown> }} Organization_Danger_Zone_Projects_LeftInputs */

const en_organization_danger_zone_projects_left = /** @type {(inputs: Organization_Danger_Zone_Projects_LeftInputs) => LocalizedString} */ (i) => {
	return /** @type {LocalizedString} */ (`Projects to delete first: ${i?.count}`)
};

/**
* | output |
* | --- |
* | "Projects to delete first: {count}" |
*
* @param {Organization_Danger_Zone_Projects_LeftInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const organization_danger_zone_projects_left = /** @type {((inputs: Organization_Danger_Zone_Projects_LeftInputs, options?: { locale?: "en" }) => LocalizedString) & import('../runtime.js').MessageMetadata<Organization_Danger_Zone_Projects_LeftInputs, { locale?: "en" }, {}>} */ ((inputs, options = {}) => {
	experimentalStaticLocale ?? options.locale ?? getLocale()
	return en_organization_danger_zone_projects_left(inputs)
});