import { expect, test } from "vitest";
import { matching, nextChoice, notChoosing, pageOf, unreachedAmong } from "./state";

const repositories = Array.from({ length: 45 }, (_, index) => ({
    fullName: `acme/repo-${String(index).padStart(2, "0")}`,
    defaultBranch: "main",
}));

test("45 repositories come 20 at a time, the last page holds the rest, and a page past either end is the nearest one", () => {
    const first = pageOf(repositories, 1);
    expect([first.rows.length, first.first, first.last, first.pages]).toEqual([20, 1, 20, 3]);
    const last = pageOf(repositories, 3);
    expect([last.rows.length, last.first, last.last]).toEqual([5, 41, 45]);
    expect(pageOf(repositories, 9).current).toBe(3);
    expect(pageOf(repositories, 0).current).toBe(1);
    expect(pageOf([], 1)).toMatchObject({ rows: [], current: 1, pages: 1, first: 0, last: 0 });
});

test("a search keeps the repositories whose name contains it whatever the case, and is blank-proof", () => {
    expect(matching(repositories, "  REPO-4 ").map(({ fullName }) => fullName)).toEqual([
        "acme/repo-40",
        "acme/repo-41",
        "acme/repo-42",
        "acme/repo-43",
        "acme/repo-44",
    ]);
    expect(matching(repositories, "  ")).toBe(repositories);
});

test("ticks survive searching and paging, opening starts from what the project keeps, and a repository no longer reached is found among the ticks", () => {
    let choice = nextChoice(notChoosing, { type: "open", saved: ["acme/gone", "acme/repo-01"] });
    choice = nextChoice(choice, { type: "go-to", page: 3 });
    choice = nextChoice(choice, { type: "toggle", name: "acme/repo-44" });
    choice = nextChoice(choice, { type: "search", text: "repo-0" });
    choice = nextChoice(choice, { type: "toggle", name: "acme/repo-01" });
    expect(choice.page).toBe(1);
    expect([...choice.ticked].sort()).toEqual(["acme/gone", "acme/repo-44"]);
    expect(unreachedAmong(choice.ticked, repositories)).toEqual(["acme/gone"]);
    expect(nextChoice(choice, { type: "close" })).toBe(notChoosing);
});
