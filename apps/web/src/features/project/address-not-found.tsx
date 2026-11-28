import { buttonVariants } from "@repo-sandbox/ui/components/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia } from "@repo-sandbox/ui/components/empty";
import { Link } from "@tanstack/react-router";
import { ArrowLeft, CircleAlert } from "lucide-react";
import { m } from "../../lib/paraglide/messages.js";

/**
 * What shows when the address names no organization: one sentence under the page's heading, "Address not found", and
 * one way back, to the application's start, the list of organizations. An organization's address that names no project
 * is not this page: the project's own tab shows that failure.
 * @returns an alert with its icon, the sentence and the link back
 * @user-journey open-a-project
 */
export function AddressNotFound() {
    return (
        <Empty role="alert">
            <EmptyHeader>
                <EmptyMedia variant="icon-destructive">
                    <CircleAlert />
                </EmptyMedia>
                <EmptyDescription>{m.address_not_found_message()}</EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
                <Link to="/" className={buttonVariants({ size: "lg", variant: "outline" })}>
                    <ArrowLeft data-icon="inline-start" aria-hidden="true" />
                    {m.address_not_found_back_to_start()}
                </Link>
            </EmptyContent>
        </Empty>
    );
}
