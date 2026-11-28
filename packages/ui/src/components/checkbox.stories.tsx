import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect } from "storybook/test";
import { Checkbox } from "./checkbox";

const meta = {
    title: "Primitives/Checkbox",
    tags: ["acceptance"],
    component: Checkbox,
} satisfies Meta<typeof Checkbox>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A checkbox is named for a screen reader and is ticked and unticked with the keyboard's Space. */
export const TicksWithTheKeyboard: Story = {
    render: () => <Checkbox aria-label="acme/billing-api" />,
    play: async ({ canvas, userEvent }) => {
        const box = canvas.getByRole("checkbox", { name: "acme/billing-api" });
        await userEvent.tab();
        await expect(box).toHaveFocus();
        await userEvent.keyboard(" ");
        await expect(box).toBeChecked();
        await userEvent.keyboard(" ");
        await expect(box).not.toBeChecked();
    },
};

/** A disabled checkbox cannot be ticked. */
export const DisabledStaysAsItIs: Story = {
    render: () => <Checkbox aria-label="acme/billing-api" disabled />,
    play: async ({ canvas }) => {
        await expect(canvas.getByRole("checkbox", { name: "acme/billing-api" })).toHaveAttribute(
            "aria-disabled",
            "true",
        );
    },
};
