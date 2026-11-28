import { takesProjects } from "@repo-sandbox/domain/organization/model";
import { Sections } from "@repo-sandbox/ui/components/details";
import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, useRouter, type ErrorComponentProps } from "@tanstack/react-router";
import { DeleteOrganizationSection } from "@/features/organization/delete-organization-section";
import { OrganizationDetails } from "@/features/organization/organization-details";
import { CreateProjectDialog } from "@/features/project/create-project-form";
import { NoProjects, ProjectsError, ProjectsLoading } from "@/features/project/project-list";
import { followedOrganizationQuery, organizationQuery } from "@/features/project/queries";
import { m } from "@/lib/paraglide/messages.js";
import { ProjectRows } from "../-components/project-rows";
import { ProjectTab } from "../-components/project-tab";
import { panelIdOf, tabIdOf } from "../-components/tab-strip";
import {
    searchOf,
    validateWorkspaceSearch,
    withDeleted,
    withCreated,
    withOpened,
    workspaceOf,
    type Workspace,
} from "../-components/workspace-address";

/** What shows while the workspace loads. */
function WorkspaceLoading() {
    return <ProjectsLoading />;
}

/** Shows that the organization cannot be read, and asks the router to load it again. */
function WorkspaceError({ error }: ErrorComponentProps) {
    const router = useRouter();
    return (
        <ProjectsError
            error={error}
            onRetry={() => {
                void router.invalidate();
            }}
        />
    );
}

/**
 * An organization's workspace: the panel of the tab shown. The Projects tab starts with the organization's Details and its
 * status, so a project's tab has the one Details of that project, and ends with the organization's Danger zone, which
 * deletes it once no project is left.
 * One panel shows at a time and one that is not shown is not kept, so opening it again reads it fresh.
 * The open tabs and the active one are in the address, so a reload or a copied address shows the same.
 */
function Workspace() {
    const { runtime, queryClient } = Route.useRouteContext();
    const { organization } = Route.useParams();
    const navigate = Route.useNavigate();
    const workspace = workspaceOf(Route.useSearch());
    const { data, isRefetchError } = useSuspenseQuery(followedOrganizationQuery(runtime, organization));
    const go = (next: Workspace) => navigate({ search: searchOf(next) });
    const create = (
        <CreateProjectDialog
            runtime={runtime}
            organization={data.addressName}
            unavailable={
                takesProjects(data.status)
                    ? undefined
                    : data.status === "preparing"
                      ? m.organization_create_project_unavailable_preparing()
                      : m.organization_create_project_unavailable_deleting()
            }
            onCreated={(project) => {
                void go(withCreated(workspace, project));
            }}
        />
    );
    return (
        <Sections>
            <div role="tabpanel" id={panelIdOf(workspace.active)} aria-labelledby={tabIdOf(workspace.active)}>
                <div
                    key={workspace.active ?? "list"}
                    className="animate-in fade-in-0 duration-150 motion-reduce:animate-none"
                >
                    {workspace.active === undefined ? (
                        <div className="flex flex-col gap-spacing-5xl">
                            <OrganizationDetails organization={data} outOfDate={isRefetchError} />
                            {data.projects.length === 0 ? (
                                <NoProjects create={create} />
                            ) : (
                                <ProjectRows
                                    organization={data.addressName}
                                    projects={data.projects}
                                    create={create}
                                    workspace={workspace}
                                    onOpen={(project) => {
                                        void go(withOpened(workspace, project, workspace.open.includes(project)));
                                    }}
                                />
                            )}
                            <DeleteOrganizationSection
                                runtime={runtime}
                                queryClient={queryClient}
                                organization={data.addressName}
                                name={data.name}
                                projectsLeft={data.projects.length}
                                status={data.status}
                            />
                        </div>
                    ) : (
                        <ProjectTab
                            key={workspace.active}
                            runtime={runtime}
                            queryClient={queryClient}
                            organization={organization}
                            project={workspace.active}
                            onDeleted={() => go(withDeleted(workspace, workspace.active ?? ""))}
                        />
                    )}
                </div>
            </div>
        </Sections>
    );
}

/**
 * An organization's workspace at its address name: `open` lists the address names of the open projects and `tab` the one
 * shown, and neither means the Projects tab alone.
 * @user-journey open-a-project Open a project
 * A person opens a project from an organization's list, to set it up and work on it.
 * Steps:
 * 1. They pick a project; it opens in its own tab beside the Projects tab, at an address made of names.
 * 2. They see its name as the page's heading, its code host connection, its repositories once it is connected, and the option to delete it.
 * 3. An address that names no organization says so and leads back to the start; a project that does not exist or cannot be loaded shows the reason and a way to try again in its own tab, while the rest keeps working.
 * Terms: Project, Project name, Project slug, Code host connection, Repository
 * @user-journey work-on-several-projects Work on several projects
 * A person keeps several projects open at once in one workspace and switches between them.
 * Steps:
 * 1. Each project they open has its own tab; one already open is never opened twice.
 * 2. They switch between the tabs and close the ones they are done with.
 * 3. After a reload, or at the same address elsewhere, the same tabs are open with the same one active.
 * Terms: Project, Project name, Project slug
 * @user-journey delete-a-project Delete a project
 * A person removes a project that is no longer needed, with all it holds, so its name can be used again.
 * Steps:
 * 1. In the project's danger zone they choose to delete it and confirm by typing its name.
 * 2. The project shows deleting and is read-only while its connection, exclusions and key are removed.
 * 3. If the removal keeps failing, the project shows deletion failed and offers Retry.
 * 4. Once removed, the project leaves the list and its name can be used again.
 * Terms: Project, Project name, Project status, Project deletion, Code host connection, Exclusion
 * @user-journey connect-a-code-host Connect a code host
 * A person connects a project to GitHub, in a ready organization, so RepoSandbox can read its code.
 * Steps:
 * 1. They choose to connect and give the App id, the Installation id and the private key; nothing is saved until they connect, and closing the form empties it.
 * 2. GitHub accepts the credentials; the key is kept only in the organization's secret store and never shown again.
 * 3. The project shows GitHub as connected with its two ids, and its status turns from needs setup to configured.
 * Terms: Project, Project status, Code host connection, Code host app id, Code host installation id, Organization status
 * @user-journey create-a-project Create a project
 * A person with an organization open adds a named project to it, so work can be set up on it.
 * Steps:
 * 1. They choose to create a project and give it a name; the name cannot be changed afterwards.
 * 2. The name must be unique in the organization whatever the letter case, and must be usable as an address.
 * 3. The project exists in the organization, shown as needing setup, with its own tab first beside the Projects tab, and the tabs already open stay.
 * 4. While the organization is preparing or being removed, they cannot create one, and are told why.
 * Terms: Organization, Organization status, Project, Project name, Project slug
 * @user-journey see-an-organization-s-status See an organization's status
 * Anyone with an organization open sees whether it is ready for a code host to be connected, or is being removed.
 * Steps:
 * 1. They see its status: preparing while its cloud resources are made, ready once they are, failed with the reason, deleting while it is removed, or deletion failed with the reason.
 * 2. While it is preparing or deleting, the status updates by itself.
 * 3. Beside a failed or deleting status they read, in words, what is happening and what to do; a status or a reason the page has no words for shows a general message, never the code.
 * Terms: Organization, Organization status, Placement, Failure reason
 * @user-journey see-the-repositories-the-installation-reaches See the repositories the installation reaches
 * A person chooses which of the repositories GitHub reaches belong to a connected project, so RepoSandbox analyses only the code they mean.
 * Steps:
 * 1. The person opens the project's repositories step and sees the repositories the installation reaches 20 at a time, A to Z, with none chosen and a search by name.
 * 2. They choose and unchoose repositories across pages and see how many are chosen.
 * 3. They save, and the project shows exactly the chosen repositories as its repositories.
 * 4. Later they open the step again, add or remove repositories and save.
 * 5. After they change the installation on GitHub, Refresh lists the new set of available repositories.
 * Terms: Project, Code host connection, Repository, Default branch
 * @user-journey exclude-files-and-folders-from-analysis Exclude files and folders from analysis
 * A person sets aside files and folders that add nothing, such as generated or vendored ones, so they are not analysed.
 * Steps:
 * 1. They choose a repository and see its files on its default branch, one level at a time.
 * 2. They exclude a file or a folder and can include it again; everything inside an excluded folder is covered by it.
 * 3. A folder with something excluded inside it shows as partly excluded, opened or not; one click on it includes everything inside, and another excludes the folder.
 * 4. When they exclude the last included thing of an opened folder, the folder is excluded and so is each folder above it that has nothing left included.
 * 5. What they excluded is kept for the project and shown again whenever they return; the project's status does not change.
 * Terms: Project, Repository, Default branch, Exclusion, Exclusion path
 * @user-journey disconnect-the-code-host Disconnect the code host
 * A person stops RepoSandbox reading a project's code, which also deletes its copy of the private key.
 * Steps:
 * 1. They choose to disconnect and confirm.
 * 2. The key is deleted and the project returns to needing setup; what the project holds stays and nothing changes on GitHub.
 * Terms: Project, Project status, Code host connection
 * @user-journey delete-an-organization Delete an organization
 * A person removes an organization that has no projects left, with the cloud resources made for it.
 * Steps:
 * 1. In its danger zone they choose to delete it and confirm by typing its name, but not while it is preparing; while projects remain, it says how many to delete first.
 * 2. The page stays and shows the organization as deleting, its name still reserved, and updates by itself while its cloud resources are removed.
 * 3. If the removal fails, the page shows deletion failed with the reason and a message saying what to do, and they delete it again to try again.
 * 4. Once its resources are gone, they move to the list of organizations, which no longer holds it, and its name can be used again.
 * Terms: Organization, Organization name, Organization status, Failure reason, Project
 */
export const Route = createFileRoute("/_workspace/$organization/")({
    validateSearch: validateWorkspaceSearch,
    loaderDeps: ({ search }) => ({ tab: workspaceOf(search).active }),
    loader: async ({ context, params, deps }) => {
        const organization = await context.queryClient.query({
            ...organizationQuery(context.runtime, params.organization),
            // A cached answer that still says preparing or deleting is asked again at once; the others change only when a person acts.
            staleTime: (query) =>
                query.state.data?.status === "preparing" || query.state.data?.status === "deleting" ? 0 : "static",
        });
        // A project's tab is titled by the project, so the organization's name stays on the Projects tab alone.
        const project = organization.projects.find((found) => found.addressName === deps.tab);
        return {
            organization: organization.name,
            title: deps.tab === undefined ? organization.name : (project?.name ?? deps.tab),
        };
    },
    pendingComponent: WorkspaceLoading,
    errorComponent: WorkspaceError,
    component: Workspace,
});
