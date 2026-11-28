import { Button } from "@repo-sandbox/ui/components/button";
import { Detail, DetailList, DetailsSection, Sections } from "@repo-sandbox/ui/components/details";
import { PROJECT_NOT_FOUND } from "@repo-sandbox/http-api/error-codes";
import { ErrorState } from "@repo-sandbox/ui/components/error-state";
import { useMutation, useQuery, useSuspenseQuery, type QueryClient } from "@tanstack/react-query";
import { RotateCw } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { CodeHostLoading, CodeHostSection, CodeHostUnreadable } from "@/features/project/connect-code-host";
import { DangerZone, DangerZoneLoading } from "@/features/project/danger-zone";
import { DeletionSection } from "@/features/project/deletion-section";
import { ProjectStatusBadge } from "@/features/project/project-status-badge";
import {
    codeHostQuery,
    connectCodeHost,
    deleteProject,
    disconnectCodeHost,
    followedOrganizationQuery,
    projectQuery,
    retryProjectDeletion,
} from "@/features/project/queries";
import { RepositoryPanel } from "@/features/project/repository-files/panel";
import { useRepositoryChoice } from "@/features/project/repository-choice/use-repository-choice";
import { RepositoriesSection } from "@/features/project/repository-list";
import type { AppRuntime } from "@/lib/api-client";
import { errorMessage, hasCode } from "@/lib/error-message";
import { m } from "@/lib/paraglide/messages.js";

/** What a project's tab needs from the workspace: the app's services, the project's names, and what a deletion does. */
type ProjectTabProps = {
    readonly runtime: AppRuntime;
    readonly queryClient: QueryClient;
    readonly organization: string;
    readonly project: string;
    /** Called once the project is gone, which the page finds by asking for its status while it is deleting, so the workspace closes the tab and shows the Projects tab. */
    readonly onDeleted: () => Promise<unknown>;
};

/**
 * What shows in a project's tab while the project loads: its name is already on the tab, so the skeleton is shaped like
 * the code host section and the Danger zone under it.
 * @returns the placeholder, announced as a status
 */
function ProjectTabLoading() {
    return (
        <div role="status" className="flex flex-col gap-spacing-xl">
            <span className="sr-only">{m.project_loading()}</span>
            <CodeHostLoading />
            <DangerZoneLoading />
        </div>
    );
}

/**
 * The project's code host section: its connection as read, and, while the organization is not ready, the waiting notice
 * in place of the step. Connecting and disconnecting go through the project's own address and read the
 * connection again.
 * @param props the app's services and the project's names
 * @returns the section, its loading or its unreadable state
 */
function CodeHost({ runtime, queryClient, organization, project }: Omit<ProjectTabProps, "onDeleted">) {
    const { data: organizationAnswer } = useSuspenseQuery(followedOrganizationQuery(runtime, organization));
    const connection = useQuery(codeHostQuery(runtime, organization, project));
    const [asking, setAsking] = useState(false);
    const disconnect = useMutation({
        mutationFn: () => disconnectCodeHost(runtime, queryClient, organization, project),
    });
    if (connection.isPending) {
        return <CodeHostLoading />;
    }
    if (connection.isError) {
        return (
            <CodeHostUnreadable
                onRetry={() => {
                    void connection.refetch();
                }}
            />
        );
    }
    return (
        <CodeHostSection
            connection={connection.data}
            ready={organizationAnswer.status === "ready"}
            onConnect={(credentials) => connectCodeHost(runtime, queryClient, organization, project, credentials)}
            disconnection={{
                open: asking,
                disconnecting: disconnect.isPending,
                failure: disconnect.error,
                onOpenChange: (next) => {
                    if (!next) {
                        disconnect.reset();
                    }
                    setAsking(next);
                },
                onConfirm: () => {
                    void disconnect
                        .mutateAsync()
                        .then(() => {
                            setAsking(false);
                        })
                        .catch(() => undefined);
                },
            }}
        />
    );
}

/**
 * The repositories of a connected project: the ones it chose, or the choice among those its installation reaches, read
 * from the code host each time. Choosing a repository of the list opens its files in a panel on the right and leaves
 * the list as it was; only a repository the project chose and GitHub still reaches is in that list.
 * @param props the app's services and the project's names
 * @returns the section and the panel
 */
function ConnectedRepositories({
    runtime,
    queryClient,
    organization,
    project,
}: Pick<ProjectTabProps, "runtime" | "queryClient" | "organization" | "project">) {
    const step = useRepositoryChoice(runtime, queryClient, organization, project);
    const [opened, setOpened] = useState<string | undefined>(undefined);
    return (
        <>
            <RepositoriesSection step={step} onOpen={setOpened} />
            <RepositoryPanel
                runtime={runtime}
                organization={organization}
                project={project}
                repository={
                    step.reading.status === "ready"
                        ? step.reading.repositories.find((repository) => repository.fullName === opened)
                        : undefined
                }
                onClose={() => {
                    setOpened(undefined);
                }}
            />
        </>
    );
}

/**
 * The Repositories section, which shows only once the project's connection is made: a project that is not connected
 * shows none, and nothing is read from the code host for it.
 * @param props the app's services and the project's names
 * @returns the section, or nothing
 */
function Repositories({
    runtime,
    queryClient,
    organization,
    project,
}: Pick<ProjectTabProps, "runtime" | "queryClient" | "organization" | "project">) {
    const connection = useQuery(codeHostQuery(runtime, organization, project));
    return connection.data?.connected === true ? (
        <ConnectedRepositories
            runtime={runtime}
            queryClient={queryClient}
            organization={organization}
            project={project}
        />
    ) : null;
}

/**
 * A project's Details with its status, under it its code host, then its repositories once it is connected, and under
 * them the Danger zone with Delete. Confirming Delete keeps the person on the page, which shows deleting. Once a
 * deletion has started, the code host, the repositories and the Danger zone give way to what the deletion is doing, so
 * nothing can be changed; when it failed, Retry is the one thing offered.
 * @param props the app's services and the project's names
 * @returns the sections
 */
function ProjectTabContent({ runtime, queryClient, organization, project }: Omit<ProjectTabProps, "onDeleted">) {
    const { data } = useSuspenseQuery(projectQuery(runtime, organization, project));
    const [asking, setAsking] = useState(false);
    const remove = useMutation({
        mutationFn: () => deleteProject(runtime, queryClient, organization, project),
    });
    const retry = useMutation({
        mutationFn: () => retryProjectDeletion(runtime, queryClient, organization, project),
    });
    return (
        <Sections>
            <DetailsSection title={m.project_details_title()}>
                <DetailList>
                    <Detail label={m.project_details_status()}>
                        <div role="status">
                            <ProjectStatusBadge status={data.status} />
                        </div>
                    </Detail>
                </DetailList>
            </DetailsSection>
            {data.status === "deleting" || data.status === "deletion failed" ? (
                <DeletionSection
                    status={data.status}
                    retrying={retry.isPending}
                    failure={retry.error}
                    onRetry={() => {
                        void retry.mutateAsync().catch(() => undefined);
                    }}
                />
            ) : (
                <>
                    <CodeHost
                        runtime={runtime}
                        queryClient={queryClient}
                        organization={organization}
                        project={project}
                    />
                    <Repositories
                        runtime={runtime}
                        queryClient={queryClient}
                        organization={organization}
                        project={project}
                    />
                    <DangerZone
                        name={data.name}
                        deletion={{
                            open: asking,
                            deleting: remove.isPending,
                            failure: remove.error,
                            onOpenChange: (next) => {
                                if (!next) {
                                    remove.reset();
                                }
                                setAsking(next);
                            },
                            onConfirm: () => {
                                void remove.mutateAsync().catch(() => undefined);
                            },
                        }}
                    />
                </>
            )}
        </Sections>
    );
}

/**
 * A project's tab: loading, then its Details, Code host, Repositories and Danger zone sections, or what its deletion is
 * doing, closing itself once the project is gone, or, when the project does not exist or cannot be read, the reason and the way to try again, in the tab alone: the header, the navigation, the list and the other tabs
 * keep working.
 * @param props the app's services, the project's names and what a deletion does
 * @returns the tab's content
 * @user-journey open-a-project
 */
export function ProjectTab(props: ProjectTabProps) {
    const { runtime, queryClient, organization, project, onDeleted } = props;
    const found = useQuery({ ...projectQuery(runtime, organization, project), retry: false });
    // The project was deleting and is no longer found: its removal finished, so the tab closes.
    const gone = found.isError && found.data?.status === "deleting" && hasCode(found.error, PROJECT_NOT_FOUND);
    const closedRef = useRef(false);
    useEffect(() => {
        if (gone && !closedRef.current) {
            closedRef.current = true;
            void onDeleted().then(() => {
                queryClient.removeQueries({
                    queryKey: projectQuery(runtime, organization, project).queryKey,
                    exact: true,
                });
            });
        }
    }, [gone, onDeleted, queryClient, runtime, organization, project]);
    if (gone) {
        return null;
    }
    if (found.isPending) {
        return <ProjectTabLoading />;
    }
    if (found.isError) {
        return (
            <ErrorState title={m.project_error_title()} message={errorMessage(found.error)}>
                <Button
                    size="lg"
                    variant="outline"
                    onClick={() => {
                        void found.refetch();
                    }}
                >
                    <RotateCw data-icon="inline-start" aria-hidden="true" />
                    {m.project_list_retry()}
                </Button>
            </ErrorState>
        );
    }
    return (
        <ProjectTabContent runtime={runtime} queryClient={queryClient} organization={organization} project={project} />
    );
}
