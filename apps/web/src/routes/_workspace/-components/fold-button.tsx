import { Button } from "@repo-sandbox/ui/components/button";
import { useSidebar } from "@repo-sandbox/ui/components/sidebar";
import { Tooltip, TooltipContent, TooltipTrigger } from "@repo-sandbox/ui/components/tooltip";
import { PanelLeft } from "lucide-react";

/**
 * The button that folds the navigation and opens it again: its name says what pressing it does, a tip gives the same
 * words on hover and on focus, and it says whether the navigation shows. On a wide window it sits in the navigation's
 * header row, over the icons' own left edge, so it stays put whether the navigation is open or a rail; on a narrow one
 * see `NarrowFoldButton`.
 * @returns the icon button
 * @user-journey navigate-the-application
 */
export function FoldButton() {
    const { isMobile, open, openMobile, toggleSidebar } = useSidebar();
    const showing = isMobile ? openMobile : open;
    const name = showing ? "Fold the navigation" : "Open the navigation";
    return (
        <Tooltip>
            <TooltipTrigger
                render={
                    <Button
                        variant="ghost"
                        size="icon"
                        aria-label={name}
                        aria-expanded={showing}
                        onClick={toggleSidebar}
                    >
                        <PanelLeft />
                    </Button>
                }
            />
            <TooltipContent side="bottom">{name}</TooltipContent>
        </Tooltip>
    );
}

/**
 * The fold button on a narrow window, where the navigation is an overlay with no header row to show: it sits at the
 * top left of the page and opens the overlay.
 * @returns the button fixed to the window, or nothing on a wide window
 */
export function NarrowFoldButton() {
    const { isMobile } = useSidebar();
    return isMobile ? (
        <div className="fixed top-spacing-xl left-spacing-xl z-30">
            <FoldButton />
        </div>
    ) : null;
}
