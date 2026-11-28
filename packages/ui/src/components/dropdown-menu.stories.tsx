import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen } from "storybook/test";
import { Button } from "./button";
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuRadioGroup,
    DropdownMenuRadioItem,
    DropdownMenuTrigger,
} from "./dropdown-menu";

const meta = {
    title: "Primitives/Dropdown menu",
    tags: ["acceptance"],
    component: DropdownMenu,
    render: (args) => (
        <DropdownMenu {...args}>
            <DropdownMenuTrigger render={<Button variant="outline" />}>Theme</DropdownMenuTrigger>
            <DropdownMenuContent>
                <DropdownMenuRadioGroup value="dark">
                    <DropdownMenuRadioItem value="dark">Dark</DropdownMenuRadioItem>
                    <DropdownMenuRadioItem value="light">Light</DropdownMenuRadioItem>
                </DropdownMenuRadioGroup>
            </DropdownMenuContent>
        </DropdownMenu>
    ),
} satisfies Meta<typeof DropdownMenu>;

export default meta;
type Story = StoryObj<typeof meta>;

/** It opens from its trigger and shows which choice is checked. */
export const ShowsTheCheckedChoice: Story = {
    play: async ({ canvas, userEvent }) => {
        await userEvent.click(canvas.getByRole("button", { name: "Theme" }));
        await expect(await screen.findByRole("menuitemradio", { name: "Dark" })).toBeChecked();
        await expect(screen.getByRole("menuitemradio", { name: "Light" })).not.toBeChecked();
    },
};
