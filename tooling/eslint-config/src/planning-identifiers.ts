/** A name that exists only while a story is being delivered, and so must not outlive it in a test's title or tag. */
export type PlanningIdentifier = {
    /** What the identifier is, as the rule's message names it. */
    readonly name: string;
    /** What it looks like in text. */
    readonly pattern: RegExp;
};

/**
 * Every kind of planning identifier the codebase refuses in a test's title or tag. A new kind is one more row: the
 * rule, its message and its test read this table and nothing else.
 */
export const planningIdentifiers: readonly PlanningIdentifier[] = [
    { name: "acceptance criterion number", pattern: /\bAC-\d+\b/ },
    { name: "work item id", pattern: /(^|\s)@\d+\b/ },
];

/**
 * The first planning identifier a text holds.
 * @param text a test's title or a tag
 * @returns the kind and the matched text, or undefined when the text holds none
 */
export const planningIdentifierIn = (text: string) => {
    for (const { name, pattern } of planningIdentifiers) {
        const found = pattern.exec(text)?.[0].trim();
        if (found !== undefined) {
            return { name, found };
        }
    }
    return undefined;
};
