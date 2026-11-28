/** The cookie the sidebar writes each time it opens or folds. */
const cookieName = "sidebar_state";

/**
 * Whether the navigation starts open. The sidebar keeps its last state in a cookie for a week; no cookie, or one this
 * app did not write, means open.
 * @param cookies the document's cookie string
 * @returns false only when the person last folded it
 */
export const readNavigationOpen = (cookies: string) => {
    const kept = cookies.split("; ").find((cookie) => cookie.startsWith(`${cookieName}=`));
    return kept?.slice(cookieName.length + 1) !== "false";
};
