import { Button } from "@repo-sandbox/ui/components/button";
import { DetailsSection } from "@repo-sandbox/ui/components/details";
import { Trash2 } from "lucide-react";
import type { ComponentProps } from "react";
import { m } from "../../lib/paraglide/messages.js";
import { DeleteOrganizationDialog } from "./delete-organization-dialog";

/**
 * An organization's Danger zone, under its projects: what deleting does in one paragraph, read before the control, and
 * Delete at the end of the row. While a project remains it says how many to delete first and Delete is unavailable, so
 * the confirmation cannot be opened; with none left Delete opens the confirmation. While the organization is being
 * removed Delete is unavailable too, and so while it is still preparing, which says when Delete comes; once its removal failed Delete asks again.
 * @param props the organization's name, how many projects it still has, whether it is being removed, whether it is still preparing, and its deletion: whether the confirmation is
 * open, whether the request is on its way, the failure of the last try if any, and what opening, closing and
 * confirming do
 * @returns the section
 */
export function OrganizationDangerZone({
    name,
    projectsLeft,
    removing,
    preparing,
    deletion,
}: {
    readonly name: string;
    readonly projectsLeft: number;
    readonly removing: boolean;
    readonly preparing: boolean;
    readonly deletion: Omit<ComponentProps<typeof DeleteOrganizationDialog>, "trigger" | "name">;
}) {
    return (
        <DetailsSection title={m.project_danger_zone_title()}>
            <div className="flex flex-col gap-spacing-lg sm:flex-row sm:items-center sm:justify-between">
                <div className="flex max-w-prose flex-col gap-spacing-xs text-sm">
                    <p className="text-muted-foreground">{m.organization_danger_zone_warning()}</p>
                    {projectsLeft > 0 ? (
                        <p role="status" className="font-medium">
                            {m.organization_danger_zone_projects_left({ count: projectsLeft })}
                        </p>
                    ) : null}
                    {preparing ? (
                        <p role="status" className="font-medium">
                            {m.organization_danger_zone_preparing()}
                        </p>
                    ) : null}
                </div>
                <DeleteOrganizationDialog
                    {...deletion}
                    name={name}
                    trigger={
                        <Button
                            variant="destructive"
                            size="lg"
                            disabled={projectsLeft > 0 || removing || preparing}
                            aria-label={m.organization_delete_label()}
                            className="shrink-0"
                        >
                            <Trash2 data-icon="inline-start" aria-hidden="true" />
                            {m.project_delete_action()}
                        </Button>
                    }
                />
            </div>
        </DetailsSection>
    );
}
