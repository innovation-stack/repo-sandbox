import { Button } from "@repo-sandbox/ui/components/button";
import { ErrorState } from "@repo-sandbox/ui/components/error-state";
import { Item, ItemActions, ItemContent, ItemGroup, ItemTitle } from "@repo-sandbox/ui/components/item";
import { NoDataState } from "@repo-sandbox/ui/components/no-data-state";
import { Skeleton } from "@repo-sandbox/ui/components/skeleton";
import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link, useRouter, type ErrorComponentProps } from "@tanstack/react-router";
import { ChevronRight, RotateCw } from "lucide-react";
import { OrganizationStatusBadge } from "@/features/organization/organization-status-badge";
import { CreateOrganizationDialog } from "@/features/organization/create-organization-form";
import { organizationsQuery } from "@/features/organization/queries";
import { errorMessage } from "@/lib/error-message";
import { m } from "@/lib/paraglide/messages.js";

/** Rows shaped like the content while the organizations load. */
const loadingRows = ["first", "second", "third", "fourth"] as const;

/** What shows while the organizations load: rows shaped like the content, announced as a status. */
function OrganizationsLoading() {
    return (
        <div role="status" className="flex flex-col gap-spacing-md">
            <span className="sr-only">{m.organization_list_loading()}</span>
            {loadingRows.map((row) => (
                <Item key={row} size="xs" variant="outline" aria-hidden="true">
                    <ItemContent>
                        <Skeleton className="h-5 w-32" />
                    </ItemContent>
                    <ItemActions>
                        <Skeleton shape="pill" className="size-4" />
                    </ItemActions>
                </Item>
            ))}
        </div>
    );
}

/** Shows that the organizations cannot be read, and asks the router to load them again. */
function OrganizationsError({ error }: ErrorComponentProps) {
    const router = useRouter();
    return (
        <ErrorState title={m.organization_list_error_title()} message={errorMessage(error)}>
            <Button
                size="lg"
                variant="outline"
                onClick={() => {
                    void router.invalidate();
                }}
            >
                <RotateCw data-icon="inline-start" aria-hidden="true" />
                {m.project_list_retry()}
            </Button>
        </ErrorState>
    );
}

/**
 * The organizations as compact rows, as the project list shows projects, with Create organization over them; a row
 * opens the organization at its own address. With none, the invitation to create the first one.
 */
function OrganizationsScreen() {
    const { runtime } = Route.useRouteContext();
    const { data: organizations } = useSuspenseQuery(organizationsQuery(runtime));
    const create = <CreateOrganizationDialog runtime={runtime} />;
    return organizations.length === 0 ? (
        <NoDataState title={m.organization_list_empty_title()} message={m.organization_start_message()}>
            {create}
        </NoDataState>
    ) : (
        <div className="flex flex-col gap-spacing-lg">
            <div className="flex justify-end">{create}</div>
            <ItemGroup aria-label={m.organizations_name()}>
                {organizations.map((organization) => (
                    <div key={organization.slug} role="listitem">
                        <Item
                            size="xs"
                            variant="outline"
                            render={<Link to="/$organization" params={{ organization: organization.slug }} />}
                        >
                            <ItemContent>
                                <ItemTitle>{organization.name}</ItemTitle>
                            </ItemContent>
                            <ItemActions>
                                <OrganizationStatusBadge status={organization.status} />
                                <ChevronRight aria-hidden="true" className="size-4 text-muted-foreground" />
                            </ItemActions>
                        </Item>
                    </div>
                ))}
            </ItemGroup>
        </div>
    );
}

/**
 * The start of the application: every organization by name, each opening at its own address.
 * @user-journey open-the-application Open the application
 * Anyone opens the product, without signing in, and reaches an organization's projects.
 * Steps:
 * 1. They see the organizations by name, each with its status, or are invited to create the first one.
 * 2. They pick an organization and its project list opens, A to Z, or invites them to create the first project.
 * 3. Every screen shows the frame, with the navigation, a header with the organization's name and the content, and fits a narrow window.
 * Terms: Organization, Project
 * @user-journey open-an-organization Open an organization
 * Anyone with the list of organizations in front of them opens one, to see its details and its projects.
 * Steps:
 * 1. They pick an organization; it opens at an address made from its name.
 * 2. They see its name, its status and its projects.
 * Terms: Organization, Organization name, Organization slug, Organization status, Project
 * @user-journey create-an-organization Create an organization
 * Anyone adds a named organization, so projects can be kept in it.
 * Steps:
 * 1. They choose to create an organization and give it a name; the name and its address cannot be changed afterwards.
 * 2. The name must be unique whatever the letter case, usable as an address, and not a word the product keeps for itself.
 * 3. The organization exists, its address made from its name, and its status shows preparing while its cloud resources are made.
 * Terms: Organization, Organization name, Organization slug, Organization status
 */
export const Route = createFileRoute("/_workspace/")({
    staticData: { title: m.organizations_name },
    loader: async ({ context }) => {
        await context.queryClient.query({ ...organizationsQuery(context.runtime), staleTime: "static" });
    },
    pendingComponent: OrganizationsLoading,
    errorComponent: OrganizationsError,
    component: OrganizationsScreen,
});
