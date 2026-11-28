import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect } from "storybook/test";
import { Kbd, KbdGroup } from "./kbd";

const meta = {
    title: "Primitives/Key hint",
    tags: ["acceptance"],
    component: Kbd,
    args: { children: "K" },
} satisfies Meta<typeof Kbd>;

export default meta;
type Story = StoryObj<typeof meta>;

export const OneKey: Story = {
    args: { children: "Esc" },
    play: async ({ canvas }) => {
        await expect(canvas.getByText("Esc")).toBeVisible();
    },
};

/** A combination is each key as its own label, with no behaviour behind them. */
export const Combination: Story = {
    render: () => (
        <KbdGroup>
            <Kbd>Ctrl</Kbd>
            <Kbd>K</Kbd>
        </KbdGroup>
    ),
    play: async ({ canvas }) => {
        await expect(canvas.getByText("Ctrl")).toBeVisible();
        await expect(canvas.getByText("K")).toBeVisible();
    },
};
