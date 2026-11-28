import { Badge } from "@repo-sandbox/ui/components/badge";
import { CircleAlert, CircleCheck, LoaderCircle, type LucideIcon } from "lucide-react";
import { m } from "@/lib/paraglide/messages.js";
import type { OrganizationAnswer } from "@/features/project/answers-by-name";

type Status = OrganizationAnswer["status"];

/** What each status shows: its word, the badge that carries it, its icon and how the icon moves. */
const statuses: Readonly<
    Record<
        Status,
        {
            readonly name: () => string;
            readonly variant: "secondary" | "default" | "destructive";
            readonly icon: LucideIcon;
            readonly motion: string;
        }
    >
> = {
    preparing: {
        name: m.organization_status_preparing,
        variant: "secondary",
        icon: LoaderCircle,
        motion: "animate-spin motion-reduce:animate-none",
    },
    ready: { name: m.organization_status_ready, variant: "default", icon: CircleCheck, motion: "" },
    failed: { name: m.organization_status_failed, variant: "destructive", icon: CircleAlert, motion: "" },
    deleting: {
        name: m.organization_status_deleting,
        variant: "secondary",
        icon: LoaderCircle,
        motion: "animate-spin motion-reduce:animate-none",
    },
    "deletion failed": {
        name: m.organization_status_deletion_failed,
        variant: "destructive",
        icon: CircleAlert,
        motion: "",
    },
};

/** What a status this screen has no word for shows: the general word, never the status itself. */
const unknownStatus = {
    name: m.organization_status_unknown,
    variant: "secondary",
    icon: CircleAlert,
    motion: "",
} as const;

/**
 * An organization's status as a badge: its word with an icon, so colour is never the only carrier. The icon of a
 * preparing or deleting organization turns, and stands still when the person asks for less motion. A status the screen
 * has no word for shows the general word, so a status the api adds later never shows as its code.
 * @param props the status
 * @returns the badge
 * @user-journey see-an-organization-s-status
 */
export function OrganizationStatusBadge({ status }: { readonly status: Status }) {
    const { name, variant, icon: Icon, motion } = Object.hasOwn(statuses, status) ? statuses[status] : unknownStatus;
    return (
        <Badge variant={variant}>
            <Icon data-icon="inline-start" aria-hidden="true" className={motion} />
            {name()}
        </Badge>
    );
}
