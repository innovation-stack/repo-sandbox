import { Button } from "@repo-sandbox/ui/components/button";
import {
    SidebarMenu,
    SidebarMenuButton,
    SidebarMenuItem,
    SidebarMenuSkeleton,
    useSidebar,
} from "@repo-sandbox/ui/components/sidebar";
import { useQuery } from "@tanstack/react-query";
import { Link, useSearch } from "@tanstack/react-router";
import { organizationsQuery } from "@/features/organization/queries";
import type { AppRuntime } from "@/lib/api-client";
import { m } from "@/lib/paraglide/messages.js";
import { useRail } from "./use-rail";
import { searchOf, workspaceOf } from "./workspace-address";

/** Rows shaped like the organizations while they load. */
const loadingRows = ["first", "second", "third"] as const;

/**
 * Every organization the application lists, A to Z as the api gives them, each leading to its workspace, the open one
 * marked as the current page. All of them show, with no list of their own to scroll, so ten or more are in view at
 * once and the navigation's own room is what limits them. While they load the rows are shaped like them, and when they
 * cannot be read the reason and Try again take their place. On the rail each row is the organization's initial, which shows only there, with
 * its name in a tip and as the link's name.
 * @param props the app's runtime and the address name of the open organization, if one is open The mark of the current row is its fill and a dot at its end, which pops in; it is off for a person who asks for less motion.
 * @returns the rows of the list
 * @user-journey navigate-the-application
 */
export function OrganizationList({
    runtime,
    current,
}: {
    readonly runtime: AppRuntime;
    readonly current: string | undefined;
}) {
    const { setOpenMobile } = useSidebar();
    const rail = useRail();
    const workspace = workspaceOf(useSearch({ strict: false }));
    const { data, isPending, isError, refetch } = useQuery(organizationsQuery(runtime));
    if (isPending) {
        return (
            <div role="status">
                <span className="sr-only">{m.organization_list_loading()}</span>
                <SidebarMenu aria-hidden="true">
                    {loadingRows.map((row) => (
                        <SidebarMenuItem key={row}>
                            <SidebarMenuSkeleton showIcon />
                        </SidebarMenuItem>
                    ))}
                </SidebarMenu>
            </div>
        );
    }
    if (isError) {
        return (
            <div
                role="alert"
                className="flex flex-col items-start gap-spacing-xs px-spacing-md text-xs group-data-[collapsible=icon]:hidden"
            >
                <span>{m.organization_list_error_title()}</span>
                <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                        void refetch();
                    }}
                >
                    {m.project_list_retry()}
                </Button>
            </div>
        );
    }
    return (
        <SidebarMenu aria-label={m.organizations_name()} className="">
            {data.map((organization) => {
                const isCurrent = organization.slug === current;
                return (
                    <SidebarMenuItem key={organization.slug}>
                        <SidebarMenuButton
                            tooltip={organization.name}
                            isActive={isCurrent}
                            aria-label={rail ? organization.name : undefined}
                            render={
                                <Link
                                    to="/$organization"
                                    params={{ organization: organization.slug }}
                                    {...(isCurrent ? { search: searchOf({ ...workspace, active: undefined }) } : {})}
                                    aria-current={isCurrent ? "page" : undefined}
                                    onClick={() => {
                                        setOpenMobile(false);
                                    }}
                                />
                            }
                        >
                            <span
                                aria-hidden="true"
                                className="hidden size-4 shrink-0 place-items-center rounded-sm bg-sidebar-border text-xs leading-none font-medium group-data-[collapsible=icon]:grid"
                            >
                                {organization.name.slice(0, 1).toUpperCase()}
                            </span>
                            <span className="group-data-[collapsible=icon]:hidden">{organization.name}</span>
                            {isCurrent ? (
                                <span
                                    aria-hidden="true"
                                    className="ml-auto size-2 shrink-0 rounded-full bg-sidebar-foreground animate-in fade-in-0 zoom-in-50 duration-150 group-data-[collapsible=icon]:hidden motion-reduce:animate-none"
                                />
                            ) : null}
                        </SidebarMenuButton>
                    </SidebarMenuItem>
                );
            })}
        </SidebarMenu>
    );
}
