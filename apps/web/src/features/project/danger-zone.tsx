import { Button } from "@repo-sandbox/ui/components/button";
import { DetailsSection } from "@repo-sandbox/ui/components/details";
import { Skeleton } from "@repo-sandbox/ui/components/skeleton";
import { Trash2 } from "lucide-react";
import type { ComponentProps } from "react";
import { m } from "../../lib/paraglide/messages.js";
import { DeleteProjectDialog } from "./delete-project-dialog";

/**
 * A project's Danger zone, the last section of its page: what deleting does in one paragraph, read before the control,
 * and Delete at the end of the row. Confirming Delete starts the deletion and the page then shows what the deletion is
 * doing in place of this section, so Delete is never offered for a project already being deleted.
 * @param props the project's name and its deletion: whether the confirmation is open, whether the request to start it is
 * on its way, the failure of the last try if any, and what opening, closing and confirming do
 * @returns the section
 * @user-journey delete-a-project
 */
export function DangerZone({
    name,
    deletion,
}: {
    readonly name: string;
    readonly deletion: Omit<ComponentProps<typeof DeleteProjectDialog>, "trigger" | "name">;
}) {
    return (
        <DetailsSection title={m.project_danger_zone_title()}>
            <div className="flex flex-col gap-spacing-lg sm:flex-row sm:items-center sm:justify-between">
                <p className="max-w-prose text-sm text-muted-foreground">{m.project_danger_zone_warning()}</p>
                <DeleteProjectDialog
                    {...deletion}
                    name={name}
                    trigger={
                        <Button
                            variant="destructive"
                            size="lg"
                            aria-label={m.project_delete_label()}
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

/**
 * The Danger zone's shape while the project loads: its heading, the paragraph and the control.
 * @returns the placeholder
 */
export function DangerZoneLoading() {
    return (
        <div aria-hidden="true" className="flex flex-col gap-spacing-lg">
            <div className="border-b pb-spacing-s">
                <Skeleton className="h-6 w-32" />
            </div>
            <div className="flex items-center justify-between gap-spacing-lg">
                <Skeleton className="h-10 w-3/5" />
                <Skeleton className="h-9 w-24" />
            </div>
        </div>
    );
}
