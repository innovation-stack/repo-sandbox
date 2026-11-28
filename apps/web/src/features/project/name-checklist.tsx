import { Check, LoaderCircle, Minus, X, type LucideIcon } from "lucide-react";
import { m } from "@/lib/paraglide/messages.js";
import { brokenRules, type NameProblem } from "./name-rules";

/** How one rule stands: not yet known, being checked, met, or broken; each is an icon, never a colour alone. */
export type Standing = "unknown" | "checking" | "met" | "broken";

const standings: Readonly<
    Record<Standing, { readonly icon: LucideIcon | undefined; readonly word: () => string; readonly tone: string }>
> = {
    unknown: { icon: Minus, word: m.project_create_rule_unchecked, tone: "text-muted-foreground" },
    checking: { icon: undefined, word: m.project_create_name_checking, tone: "text-muted-foreground" },
    met: { icon: Check, word: m.project_create_rule_met, tone: "text-foreground" },
    broken: { icon: X, word: m.project_create_rule_unmet, tone: "text-destructive" },
};

/** What the last check of a name found: the name it asked about, and whether it is free, or undefined when unanswered. */
export type FreeAnswer = { readonly name: string; readonly free: boolean | undefined } | undefined;

/**
 * How the length and the characters rules stand for a typed name, as it is typed.
 * @param name what the person typed
 * @returns one standing per rule
 */
export function writtenStandings(name: string): readonly [Standing, Standing] {
    const broken = brokenRules(name);
    const standing = (...rules: readonly NameProblem[]): Standing =>
        name.length === 0 ? "unknown" : rules.some((rule) => broken.includes(rule)) ? "broken" : "met";
    return [standing("tooLong"), standing("characters")];
}

/**
 * How the last rule, that no other holds the name, stands for a typed name. A check of a name the person typed past is
 * dropped, so only an answer for this very name counts.
 * @param name what the person typed
 * @param answer what the last check found
 * @returns whether the name is still waiting to be checked, and the rule's standing
 */
export function freeStandingOf(name: string, answer: FreeAnswer): { waiting: boolean; standing: Standing } {
    const waiting = brokenRules(name).length === 0 && answer?.name !== name;
    const known = answer?.name === name ? answer : undefined;
    const standing: Standing = waiting
        ? "checking"
        : known?.free === undefined
          ? "unknown"
          : known.free
            ? "met"
            : "broken";
    return { waiting, standing };
}

/**
 * The words that say how the last rule stands: only while it is checked and when it is broken, since a met rule is its
 * check icon alone.
 * @param standing how the rule stands
 * @returns the result, or undefined when the icon says it all
 */
export function freeResultOf(standing: Standing): string | undefined {
    return standing === "checking"
        ? m.project_create_name_checking()
        : standing === "broken"
          ? m.project_create_name_used()
          : undefined;
}

/**
 * Whether a typed name may be submitted: it follows the length and character rules, and no check says another holds
 * it or is still under way. A check that could not be answered does not stop it; creating still refuses a used name.
 * @param name what the person typed
 * @param answer what the last check found
 * @returns true when the create button may be enabled
 */
export function canSubmitName(name: string, answer: FreeAnswer): boolean {
    const [length, characters] = writtenStandings(name);
    const { waiting, standing } = freeStandingOf(name, answer);
    return length === "met" && characters === "met" && !waiting && standing !== "broken";
}

/**
 * One rule of the checklist: its icon (a tiny loading indicator while it is checked), its words and, if any, its
 * result. A result is a status named by its own message, so the state is found by role and name, never by its icon.
 */
export function Rule({
    standing,
    children,
    result,
}: {
    standing: Standing;
    children: string;
    result?: string | undefined;
}) {
    const { icon: Icon, word, tone } = standings[standing];
    return (
        <li className={`flex items-center gap-spacing-xs ${tone}`}>
            {Icon === undefined ? (
                <LoaderCircle aria-hidden="true" className="size-3 shrink-0 animate-spin motion-reduce:animate-none" />
            ) : (
                <Icon aria-hidden="true" className="size-3 shrink-0" />
            )}
            <span>{children}</span>
            {result === undefined ? (
                <span className="sr-only">{word()}</span>
            ) : (
                <span role="status" aria-label={result} className="font-medium">
                    {result}
                </span>
            )}
        </li>
    );
}
