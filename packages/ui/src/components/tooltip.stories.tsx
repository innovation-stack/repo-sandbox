import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, userEvent, waitFor } from "storybook/test";
import { Tooltip, TooltipContent, TooltipTrigger } from "./tooltip";

const meta = {
    title: "Primitives/Tooltip",
    tags: ["acceptance"],
    component: Tooltip,
    render: () => (
        <Tooltip>
            <TooltipTrigger render={<button type="button">Fold</button>} />
            <TooltipContent>Fold the navigation</TooltipContent>
        </Tooltip>
    ),
} satisfies Meta<typeof Tooltip>;

export default meta;
type Story = StoryObj<typeof meta>;

export const OnHover: Story = {
    play: async ({ canvas }) => {
        await userEvent.hover(canvas.getByRole("button", { name: "Fold" }));
        // The tip fades in, so it is visible once its animation has run.
        const tip = await screen.findByText("Fold the navigation");
        await waitFor(() => expect(tip).toBeVisible());
    },
};
