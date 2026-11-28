import { createFileRoute, redirect } from "@tanstack/react-router";
import { searchOf } from "../../-components/workspace-address";

/**
 * A project's old address, which keeps working: it opens the organization's workspace with that project's tab open and
 * shown, so a saved link or a name typed in the address bar lands where the project now is.
 */
export const Route = createFileRoute("/_workspace/$organization/$project/")({
    beforeLoad: ({ params }) => {
        // eslint-disable-next-line @typescript-eslint/only-throw-error -- the router's way to redirect
        throw redirect({
            to: "/$organization",
            params: { organization: params.organization },
            search: searchOf({ open: [params.project], active: params.project }),
        });
    },
});
