import { PageOpening } from "@repo-sandbox/ui/components/page-opening";
import {
    Sidebar,
    SidebarContent,
    SidebarFooter,
    SidebarGroup,
    SidebarGroupLabel,
    SidebarHeader,
    SidebarInset,
    SidebarProvider,
    SidebarRail,
    useSidebar,
} from "@repo-sandbox/ui/components/sidebar";
import { Trail, TrailCurrent, TrailStep } from "@repo-sandbox/ui/components/trail";
import { createFileRoute, Link, Outlet, useMatches, useParams } from "@tanstack/react-router";
import type { CSSProperties } from "react";
import { isOrganizationNotFound } from "@/features/project/answers-by-name";
import type { AppRuntime } from "@/lib/api-client";
import { m } from "@/lib/paraglide/messages.js";
import { readNavigationOpen } from "@/lib/sidebar-state";
import { FoldButton, NarrowFoldButton } from "./-components/fold-button";
import { ThemeSwitch } from "./-components/theme-switch";
import { OrganizationList } from "./-components/organization-list";
import { WorkspaceTabs } from "./-components/tab-strip";

/** A word of a screen as a message, read when the screen draws, so it follows the language. */
type Message = () => string;

declare module "@tanstack/react-router" {
    /** What a screen gives the frame through its route: the title that opens its page. */
    // eslint-disable-next-line @typescript-eslint/consistent-type-definitions -- module augmentation merges only interfaces
    interface StaticDataRouteOption {
        /** The title that opens the page; a screen gives one, or returns `{ title }` from its loader when it is data, and a route without one opens no page. */
        readonly title?: Message;
    }
}

/**
 * The navigation: the organizations the application lists, then the navigation's entries under their own label, and at its foot the
 * theme switch. Its edge folds and opens it. The entries are there only while an organization is open.
 * @param props the app's runtime and the address name of the open organization, if one is open
 * @returns the sidebar
 */
function Navigation({
    runtime,
    organization,
}: {
    readonly runtime: AppRuntime;
    readonly organization: string | undefined;
}) {
    const { open, openMobile, isMobile } = useSidebar();
    const name = (isMobile ? openMobile : open) ? "Fold the navigation" : "Open the navigation";
    return (
        <Sidebar collapsible="icon">
            <nav aria-label={m.navigation_label()} className="flex size-full flex-col">
                {isMobile ? null : (
                    <SidebarHeader>
                        <FoldButton />
                    </SidebarHeader>
                )}
                <SidebarContent>
                    <SidebarGroup>
                        <SidebarGroupLabel>{m.organizations_name()}</SidebarGroupLabel>
                        <OrganizationList runtime={runtime} current={organization} />
                    </SidebarGroup>
                </SidebarContent>
                <SidebarFooter>
                    <ThemeSwitch />
                </SidebarFooter>
                <SidebarRail aria-label={`${name} by its edge`} title={`${name} by its edge`} />
            </nav>
        </Sidebar>
    );
}

/**
 * What the header says: the trail, the product's name and the organization as the current step, and the page's title.
 * The title is the loader's, or else the one the route's static data gives; none opens no page. The trail stays the organization's whatever a tab shows, while the title is the open project's on its tab.
 * @param props the address name of the open organization, if one is open
 * @returns the trail and the title, for the frame to place
 */
function useHeaderParts(organization: string | undefined) {
    const innermost = useMatches().at(-1);
    const data: unknown = innermost?.loaderData;
    const loaded =
        typeof data === "object" && data !== null && "title" in data && typeof data.title === "string"
            ? data.title
            : undefined;
    const named =
        typeof data === "object" && data !== null && "organization" in data && typeof data.organization === "string"
            ? data.organization
            : loaded;
    const fixed = innermost?.staticData.title?.();
    const nothingHere = innermost?.status === "error" && isOrganizationNotFound(innermost.error);
    const trail = (
        <Trail>
            {organization === undefined || named === undefined ? (
                <TrailCurrent>{m.product_name()}</TrailCurrent>
            ) : (
                <>
                    <TrailStep render={<Link to="/" />}>{m.product_name()}</TrailStep>
                    <TrailCurrent>{named}</TrailCurrent>
                </>
            )}
        </Trail>
    );
    const title = nothingHere ? m.address_not_found_heading() : (loaded ?? fixed);
    return { trail, title };
}

/** The frame: a bar across the top of the content with the trail and the workspace's tabs, and under it the page's title and the page. */
function Frame() {
    const { runtime } = Route.useRouteContext();
    const { organization } = useParams({ strict: false });
    const innermost = useMatches().at(-1);
    const unknown = innermost?.status === "error" && isOrganizationNotFound(innermost.error);
    const open = unknown ? undefined : organization;
    const { trail, title } = useHeaderParts(open);
    return (
        <SidebarProvider
            defaultOpen={readNavigationOpen(document.cookie)}
            style={
                {
                    "--sidebar-width": "var(--size-navigation)",
                    "--sidebar-width-icon": "var(--size-navigation-rail)",
                } as CSSProperties
            }
        >
            <NarrowFoldButton />
            <Navigation runtime={runtime} organization={open} />
            <SidebarInset>
                <div className="flex min-h-svh flex-col">
                    <div className="flex flex-wrap items-center gap-x-spacing-xl gap-y-spacing-xs border-b px-spacing-xl py-spacing-md">
                        <span aria-hidden="true" className="w-10 shrink-0 md:hidden" />
                        {trail}
                        {open === undefined ? null : <WorkspaceTabs runtime={runtime} organization={open} />}
                    </div>
                    <div className="mx-auto flex w-full max-w-168 flex-col gap-spacing-xl p-spacing-xl">
                        {title === undefined ? null : <PageOpening title={title} />}
                        <div className="text-base leading-6.5">
                            <Outlet />
                        </div>
                    </div>
                </div>
            </SidebarInset>
        </SidebarProvider>
    );
}

/**
 * The frame of every screen: the navigation, the bar with the trail and the tabs, and the content.
 * @user-journey choose-a-theme Choose a theme
 * Anyone picks how the product looks: Dark, Light or System.
 * Steps:
 * 1. Until they choose, the look is Dark; they choose one and the frame changes at once.
 * 2. The choice shows on their next visit; System follows their system.
 * Terms: None
 * @user-journey navigate-the-application Navigate the application
 * Anyone moves around the product through its navigation, on a wide or a narrow window.
 * Steps:
 * 1. The navigation shows each organization by name; it can be folded to icons or opened.
 * 2. It stays as they left it, also after a reload.
 * Terms: Organization
 */
export const Route = createFileRoute("/_workspace")({
    component: Frame,
});
