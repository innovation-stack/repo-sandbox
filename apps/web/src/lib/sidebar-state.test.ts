import { describe, expect, it } from "vitest";
import { readNavigationOpen } from "./sidebar-state";

describe("whether the navigation starts open", () => {
    it("is open with no cookie, or none of the sidebar's", () => {
        expect(readNavigationOpen("")).toBe(true);
        expect(readNavigationOpen("theme=dark; other=1")).toBe(true);
    });

    it("follows the sidebar's own cookie among others", () => {
        expect(readNavigationOpen("a=1; sidebar_state=false; b=2")).toBe(false);
        expect(readNavigationOpen("a=1; sidebar_state=true")).toBe(true);
    });

    it("is open for a value the sidebar did not write", () => {
        expect(readNavigationOpen("sidebar_state=maybe")).toBe(true);
    });
});
