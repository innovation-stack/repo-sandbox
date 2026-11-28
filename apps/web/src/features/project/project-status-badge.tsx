import { Badge } from "@repo-sandbox/ui/components/badge";
import { CircleAlert, CircleCheck, CircleDashed, LoaderCircle, type LucideIcon } from "lucide-react";
import { m } from "@/lib/paraglide/messages.js";
import type { NamedProject } from "./answers-by-name";

/** What each status shows: its word, the badge that carries it and its icon, so colour is never the only carrier. */
const statuses: Readonly<
    Record<
        NamedProject["status"],
        {
            readonly name: () => string;
            readonly variant: "secondary" | "default" | "destructive";
            readonly icon: LucideIcon;
        }
    >
> = {
    "needs setup": { name: m.project_status_needs_setup, variant: "secondary", icon: CircleDashed },
    configured: { name: m.project_status_configured, variant: "default", icon: CircleCheck },
    deleting: { name: m.project_status_deleting, variant: "secondary", icon: LoaderCircle },
    "deletion failed": { name: m.project_status_deletion_failed, variant: "destructive", icon: CircleAlert },
};

/**
 * A project's status as a badge, in the shades the organization's status uses: its word with an icon. The Projects tab's
 * rows and the project's tab both show it, so the two read alike.
 * @param props the status
 * @returns the badge
 */
export function ProjectStatusBadge({ status }: { readonly status: NamedProject["status"] }) {
    const { name, variant, icon: Icon } = statuses[status];
    return (
        <Badge variant={variant}>
            <Icon data-icon="inline-start" aria-hidden="true" />
            {name()}
        </Badge>
    );
}
