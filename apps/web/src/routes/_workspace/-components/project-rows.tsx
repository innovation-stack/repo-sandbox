import { Button } from "@repo-sandbox/ui/components/button";
import { Item, ItemActions, ItemContent, ItemGroup, ItemTitle } from "@repo-sandbox/ui/components/item";
import { Tooltip, TooltipContent, TooltipTrigger } from "@repo-sandbox/ui/components/tooltip";
import { Link } from "@tanstack/react-router";
import { ExternalLink } from "lucide-react";
import type { ReactNode } from "react";
import type { NamedProject } from "@/features/project/answers-by-name";
import { ProjectStatusBadge } from "@/features/project/project-status-badge";
import { m } from "@/lib/paraglide/messages.js";
import { searchOf, withOpened, type Workspace } from "./workspace-address";

/**
 * The projects of the organization as compact rows, as the project list shows them, each with a second control beside
 * its link: the icon that opens the project in a tab without leaving the list, or brings its tab forward when it is
 * already open. The link opens the project's tab and shows it; both keep one tab per project.
 * @param props the organization's address name, its projects in the order to show, the control to create, the tabs now,
 * and what the icon does
 * @returns the list
 * @user-journey open-a-project
 */
export function ProjectRows({
    organization,
    projects,
    create,
    workspace,
    onOpen,
}: {
    readonly organization: string;
    readonly projects: readonly NamedProject[];
    readonly create: ReactNode;
    readonly workspace: Workspace;
    readonly onOpen: (project: string) => void;
}) {
    return (
        <div className="flex flex-col gap-spacing-lg">
            <div className="flex justify-end">{create}</div>
            <ItemGroup aria-label={m.projects_name()}>
                {projects.map((project) => (
                    <div key={project.addressName} role="listitem">
                        <Item size="xs" variant="outline" className="relative">
                            <ItemContent>
                                <ItemTitle>
                                    <Link
                                        to="/$organization"
                                        params={{ organization }}
                                        search={searchOf(withOpened(workspace, project.addressName, true))}
                                        className="rounded-sm outline-none after:absolute hover:underline after:inset-0 focus-visible:ring-3 focus-visible:ring-ring/50"
                                    >
                                        {project.name}
                                    </Link>
                                </ItemTitle>
                            </ItemContent>
                            <ItemActions>
                                <ProjectStatusBadge status={project.status} />
                                <Tooltip>
                                    <TooltipTrigger
                                        render={
                                            <Button
                                                variant="ghost"
                                                size="icon-sm"
                                                className="relative z-10"
                                                aria-label={m.project_open_in_tab({ name: project.name })}
                                                onClick={() => {
                                                    onOpen(project.addressName);
                                                }}
                                            >
                                                <ExternalLink aria-hidden="true" />
                                            </Button>
                                        }
                                    />
                                    <TooltipContent>{m.project_open_in_tab({ name: project.name })}</TooltipContent>
                                </Tooltip>
                            </ItemActions>
                        </Item>
                    </div>
                ))}
            </ItemGroup>
        </div>
    );
}
