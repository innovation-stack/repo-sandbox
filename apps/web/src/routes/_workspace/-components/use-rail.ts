import { useSidebar } from "@repo-sandbox/ui/components/sidebar";

/**
 * Whether the navigation is the rail of icons: folded on a wide window. On a narrow window it is an overlay that always
 * shows names.
 * @returns true while only icons show
 */
export function useRail() {
    const { state, isMobile } = useSidebar();
    return state === "collapsed" && !isMobile;
}
