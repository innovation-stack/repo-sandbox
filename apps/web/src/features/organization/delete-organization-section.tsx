import { useMutation, useQuery, type QueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import type { AppRuntime } from "@/lib/api-client";
import { isOrganizationNotFound, type OrganizationAnswer } from "@/features/project/answers-by-name";
import { followedOrganizationQuery } from "@/features/project/queries";
import { OrganizationDangerZone } from "./organization-danger-zone";
import { deleteOrganization, forgetOrganization } from "./queries";

/**
 * An organization's Danger zone with its deletion working: confirming starts the deletion, which closes the
 * confirmation and leaves the person on the page, where the organization shows deleting; once its resources are removed
 * the organization is gone, and the person is taken to the list of organizations, which no longer holds it. A failure
 * stays in the confirmation, which asks again when Delete organization is pressed once more. Closing the confirmation
 * forgets the last failure. An organization whose removal failed shows it, and Delete asks again.
 * @param props the app's services, the organization's address name and name, how many projects it still has, and its
 * status
 * @returns the Danger zone
 * @user-journey delete-an-organization
 */
export function DeleteOrganizationSection({
    runtime,
    queryClient,
    organization,
    name,
    projectsLeft,
    status,
}: {
    readonly runtime: AppRuntime;
    readonly queryClient: QueryClient;
    readonly organization: string;
    readonly name: string;
    readonly projectsLeft: number;
    readonly status: OrganizationAnswer["status"];
}) {
    const navigate = useNavigate();
    const [asking, setAsking] = useState(false);
    const remove = useMutation({
        mutationFn: () => deleteOrganization(runtime, queryClient, organization),
        onSuccess: () => {
            setAsking(false);
        },
    });
    // The page follows the organization while it is deleting; once its address answers not found, the removal is over.
    // It shares the page's cached answer, so reading it here asks for nothing more at mount.
    const followed = useQuery({ ...followedOrganizationQuery(runtime, organization), staleTime: Infinity });
    const gone = followed.isError && isOrganizationNotFound(followed.error);
    useEffect(() => {
        if (gone) {
            // The page leaves the organization first: reading it again once it is gone would fail.
            void navigate({ to: "/" }).then(() => {
                forgetOrganization(runtime, queryClient, organization);
            });
        }
    }, [gone, navigate, runtime, queryClient, organization]);
    return (
        <OrganizationDangerZone
            name={name}
            projectsLeft={projectsLeft}
            removing={status === "deleting"}
            preparing={status === "preparing"}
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
                    remove.mutate();
                },
            }}
        />
    );
}
