// A `@user-journey` tag, as the lint rules and the journey graph read it. A journey is described once:
// `@user-journey <id> <Name>`, then a line of purpose, `Steps:` numbered 1…n and `Terms:` (the domain terms it uses, or
// `None`). Anywhere else, `@user-journey <id>` alone marks a file that implements it.

/** A journey's id: lower-case words joined by hyphens, and never changed once given. */
const journeyId = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** One numbered step of a journey, with the line it starts on, counted from the comment's first line. */
type Step = { readonly n: number; readonly text: string; readonly offset: number };

/** What is wrong with a tag's shape, as a message id of the rule that reports it. */
type ShapeProblem = "id" | "undescribed" | "unnumbered" | "noTerms" | "referenceWithText";

/** One `@user-journey` tag of a comment. */
export type JourneyTag = {
    readonly id: string;
    /** The journey's name in the product owner's words; empty for a reference. */
    readonly name: string;
    readonly purpose: string;
    readonly steps: readonly Step[];
    /** The domain terms it uses, as written; empty for `None` and for a reference. */
    readonly terms: readonly string[];
    /** The line the tag is on, counted from the comment's first line. */
    readonly offset: number;
    readonly problems: readonly ShapeProblem[];
};

/**
 * One line of a block comment without its margin: the leading stars and the spaces around the text.
 * @param line a line of the comment
 * @returns the text on it
 */
const withoutMargin = (line: string) => line.trim().replace(/^\*+/, "").trim();

const stepLine = /^(\d+)\.\s+(.*)$/;

/**
 * Reads the description that follows a named tag.
 * @param lines the tag's lines after its own, each with its offset
 * @returns its purpose, steps, terms and what is wrong with them
 */
const describedBy = (lines: readonly { readonly text: string; readonly offset: number }[]) => {
    const problems: ShapeProblem[] = [];
    const stepsAt = lines.findIndex((line) => line.text === "Steps:");
    const termsAt = lines.findIndex((line) => line.text.startsWith("Terms:"));
    const purpose =
        stepsAt > 0 && termsAt > stepsAt
            ? lines
                  .slice(0, stepsAt)
                  .map((line) => line.text)
                  .join(" ")
            : "";
    if (purpose === "") {
        return { purpose, steps: [], terms: [], problems: ["undescribed" as const] };
    }
    const steps: { n: number; text: string; offset: number }[] = [];
    for (const line of lines.slice(stepsAt + 1, termsAt)) {
        const numbered = stepLine.exec(line.text);
        const last = steps.at(-1);
        if (numbered !== null) {
            steps.push({ n: Number(numbered[1]), text: numbered[2] ?? "", offset: line.offset });
        } else if (last === undefined) {
            problems.push("unnumbered");
        } else {
            last.text = `${last.text} ${line.text}`;
        }
    }
    if (steps.length === 0 || steps.some((step, at) => step.n !== at + 1)) {
        problems.push("unnumbered");
    }
    const written = lines
        .slice(termsAt)
        .map((line) => line.text)
        .join(" ")
        .slice("Terms:".length)
        .trim();
    const terms = written === "None" ? [] : written.split(",").map((term) => term.trim());
    if (written === "" || terms.some((term) => term === "")) {
        problems.push("noTerms");
    }
    return { purpose, steps, terms: written === "None" ? [] : terms, problems: [...new Set(problems)] };
};

/**
 * Every `@user-journey` tag in a block comment.
 * @param comment the text between the comment's opening and closing marks
 * @returns each tag, described or a reference, with what is wrong with its shape
 */
export const journeyTags = (comment: string): JourneyTag[] => {
    const lines = comment.split("\n").map((line, offset) => ({ text: withoutMargin(line), offset }));
    const opened: { head: string; offset: number; lines: { text: string; offset: number }[] }[] = [];
    let open: (typeof opened)[number] | undefined;
    for (const line of lines) {
        if (line.text === "@user-journey" || line.text.startsWith("@user-journey ")) {
            open = { head: line.text.slice("@user-journey".length).trim(), offset: line.offset, lines: [] };
            opened.push(open);
        } else if (line.text.startsWith("@")) {
            open = undefined;
        } else if (open !== undefined && line.text !== "") {
            open.lines.push(line);
        }
    }
    return opened.map(({ head, offset, lines: own }) => {
        const [id = "", ...words] = head.split(/\s+/).filter((word) => word !== "");
        const name = words.join(" ");
        const idProblems: ShapeProblem[] = journeyId.test(id) ? [] : ["id"];
        if (name === "") {
            return {
                id,
                name,
                purpose: "",
                steps: [],
                terms: [],
                offset,
                problems: [...idProblems, ...(own.length > 0 ? ["referenceWithText" as const] : [])],
            };
        }
        const described = describedBy(own);
        return { id, name, offset, ...described, problems: [...idProblems, ...described.problems] };
    });
};
