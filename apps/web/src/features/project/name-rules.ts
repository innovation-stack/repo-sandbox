import { ProjectName } from "@repo-sandbox/domain/project/model";
import { Schema } from "effect";
import { m } from "@/lib/paraglide/messages.js";

/** The reason each broken rule shows beside the field, in the product's words. */
export const reasonOf = {
    empty: m.project_create_reason_empty,
    tooLong: m.project_create_reason_too_long,
    characters: m.project_create_reason_characters,
    spaces: m.project_create_reason_spaces,
} as const;

/** Which rule a typed name breaks. */
export type NameProblem = keyof typeof reasonOf;

/** The domain's checks of a project name, in the order its model states them: no outer spaces, length, characters. */
const [spacesCheck, lengthCheck, charactersCheck] = ProjectName.ast.checks ?? [];

const holds = (check: typeof spacesCheck, name: string): boolean =>
    check === undefined || Schema.is(Schema.String.pipe(Schema.check(check)))(name);

/**
 * Finds every rule a typed name breaks, as the domain's project name does, so the rule lives once.
 * @param typed what the person typed
 * @returns the rules it breaks, empty when it follows them all
 */
export function brokenRules(typed: string): readonly NameProblem[] {
    // The domain decodes the name to NFC first, so the checks run on that form.
    const name = typed.normalize("NFC");
    const lengthBroken = !holds(lengthCheck, name);
    return [
        ...(lengthBroken ? [name.length === 0 ? ("empty" as const) : ("tooLong" as const)] : []),
        ...(holds(charactersCheck, name) ? [] : (["characters"] as const)),
        ...(holds(spacesCheck, name) ? [] : (["spaces"] as const)),
    ];
}

/**
 * Finds the first rule a typed name breaks, the one whose reason shows beside the field.
 * @param name what the person typed
 * @returns the rule it breaks, or undefined when it follows the rules
 */
export function ruleProblem(name: string): NameProblem | undefined {
    return brokenRules(name)[0];
}
