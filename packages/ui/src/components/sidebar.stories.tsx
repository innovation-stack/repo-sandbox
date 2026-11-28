import type { Meta, StoryObj } from "@storybook/react-vite";
import type { ComponentProps, CSSProperties } from "react";
import { House, Settings } from "lucide-react";
import { expect, screen, userEvent, waitFor } from "storybook/test";
import {
    Sidebar,
    SidebarContent,
    SidebarGroup,
    SidebarGroupLabel,
    SidebarHeader,
    SidebarInset,
    SidebarMenu,
    SidebarMenuBadge,
    SidebarMenuButton,
    SidebarMenuItem,
    SidebarMenuSkeleton,
    SidebarProvider,
    SidebarRail,
    SidebarTrigger,
} from "./sidebar";

/** A link for an entry to render as, as the app's router link is. */
// eslint-disable-next-line jsx-a11y-x/anchor-has-content -- the entry gives the content as children
const Anchor = (props: ComponentProps<"a">) => <a {...props} />;

/** The widths the app gives the navigation: the provider reads them from inline custom properties, so they come through its `style`. */
const widths = {
    "--sidebar-width": "var(--size-navigation)",
    "--sidebar-width-icon": "var(--size-navigation-rail)",
} as CSSProperties;

/** The sidebar as an app composes it: a header holding the fold button, one group of entries, a rail to pick, and the page beside it. */
function Shell({ defaultOpen = true, badge = false, loading = false }: Props) {
    return (
        <SidebarProvider defaultOpen={defaultOpen} style={widths}>
            <Sidebar collapsible="icon">
                <SidebarHeader>
                    <SidebarTrigger />
                </SidebarHeader>
                <SidebarContent>
                    <SidebarGroup>
                        <SidebarGroupLabel>Places</SidebarGroupLabel>
                        <SidebarMenu>
                            <SidebarMenuItem>
                                <SidebarMenuButton tooltip="Home" isActive render={<Anchor href="#home" />}>
                                    <House />
                                    <span>Home</span>
                                </SidebarMenuButton>
                                {badge ? <SidebarMenuBadge>3</SidebarMenuBadge> : null}
                            </SidebarMenuItem>
                            <SidebarMenuItem>
                                <SidebarMenuButton tooltip="Settings" render={<Anchor href="#settings" />}>
                                    <Settings />
                                    <span>Settings</span>
                                </SidebarMenuButton>
                            </SidebarMenuItem>
                            {loading ? (
                                <SidebarMenuItem>
                                    <SidebarMenuSkeleton showIcon />
                                </SidebarMenuItem>
                            ) : null}
                        </SidebarMenu>
                    </SidebarGroup>
                </SidebarContent>
                <SidebarRail aria-label="Toggle by the edge" title="Toggle by the edge" />
            </Sidebar>
            <SidebarInset>
                {/* Below the sidebar's width the header row is gone, so the button sits over the page. */}
                <header className="md:hidden">
                    <SidebarTrigger />
                </header>
                <p>The page beside the sidebar.</p>
            </SidebarInset>
        </SidebarProvider>
    );
}

type Props = { readonly defaultOpen?: boolean; readonly badge?: boolean; readonly loading?: boolean };

const meta = {
    title: "Primitives/Sidebar",
    tags: ["acceptance"],
    component: Shell,
    parameters: { layout: "fullscreen" },
} satisfies Meta<typeof Shell>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The sidebar shows beside the page from RepoSandbox's `md`; below it the page shows a sheet instead, which Overlay covers. */
const beside = { viewport: { value: "md", isRotated: false } };

const sidebarOf = (canvasElement: HTMLElement) => canvasElement.querySelector("[data-slot='sidebar']");

export const Expanded: Story = {
    globals: beside,
    play: async ({ canvas, canvasElement }) => {
        await expect(canvas.getByRole("link", { name: "Home" })).toHaveAttribute("data-active");
        await expect(sidebarOf(canvasElement)).toHaveAttribute("data-state", "expanded");
        await userEvent.click(canvas.getByRole("button", { name: "Toggle Sidebar" }));
        await expect(sidebarOf(canvasElement)).toHaveAttribute("data-state", "collapsed");
    },
};

export const Rail: Story = {
    args: { defaultOpen: false },
    globals: beside,
    play: async ({ canvas, canvasElement }) => {
        const sidebar = sidebarOf(canvasElement);
        await expect(sidebar).toHaveAttribute("data-state", "collapsed");
        // The folded rail keeps its width in every density: the fold button and each entry sit inside it.
        const rail = canvasElement.querySelector("[data-sidebar='sidebar']")?.getBoundingClientRect();
        if (!rail) {
            throw new Error("The sidebar's panel is missing");
        }
        for (const control of [
            ...canvas.getAllByRole("link"),
            canvas.getByRole("button", { name: "Toggle Sidebar" }),
        ]) {
            const box = control.getBoundingClientRect();
            await expect(box.left).toBeGreaterThanOrEqual(rail.left);
            await expect(box.right).toBeLessThanOrEqual(rail.right);
        }
        await userEvent.hover(canvas.getByRole("link", { name: "Home" }));
        const tip = await screen.findByText("Home", { selector: "[data-slot='tooltip-content']" });
        await waitFor(() => expect(tip).toBeVisible());
    },
};

export const WithBadge: Story = { args: { badge: true } };

export const Loading: Story = { args: { loading: true } };

export const Overlay: Story = {
    globals: { viewport: { value: "xs", isRotated: false } },
    play: async ({ canvas }) => {
        await userEvent.click(canvas.getByRole("button", { name: "Toggle Sidebar" }));
        const dialog = await screen.findByRole("dialog");
        await waitFor(() => expect(dialog).toBeVisible());
    },
};
