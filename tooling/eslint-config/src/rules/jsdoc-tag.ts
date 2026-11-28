/**
 * One line of a block comment without its margin: the leading stars and the spaces around the text.
 * @param line a line of the comment
 * @returns the text on it
 */
const withoutMargin = (line: string) => {
    let text = line.trim();
    while (text.startsWith("*")) {
        text = text.slice(1);
    }
    return text.trim();
};

/**
 * The text of a JSDoc tag in a block comment: what follows the tag on its line and on the lines after it, up to the
 * next tag.
 * @param comment the text between the comment's opening and closing marks
 * @param tag the tag's name, without the `@`
 * @returns the tag's text with its lines joined by a space, or undefined when the comment has no such tag
 */
export const tagText = (comment: string, tag: string) => {
    const lines = comment.split("\n").map((line) => withoutMargin(line));
    const at = lines.findIndex((line) => line === `@${tag}` || line.startsWith(`@${tag} `));
    if (at < 0) {
        return undefined;
    }
    const rest = lines.slice(at + 1);
    const next = rest.findIndex((line) => line.startsWith("@"));
    const own = [lines[at]?.slice(tag.length + 1) ?? "", ...(next < 0 ? rest : rest.slice(0, next))];
    return own
        .map((line) => line.trim())
        .filter((line) => line !== "")
        .join(" ");
};
