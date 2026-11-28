import { createRootRouteWithContext, Outlet } from "@tanstack/react-router";
import type { RouterContext } from "../lib/router-context";

/** Every screen sits inside this one. */
export const Route = createRootRouteWithContext<RouterContext>()({
    component: () => (
        <div className="min-h-screen bg-background text-foreground">
            <Outlet />
        </div>
    ),
});
