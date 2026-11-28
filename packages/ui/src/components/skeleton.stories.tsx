import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect } from "storybook/test";
import { Skeleton } from "./skeleton";

const meta = {
    title: "Primitives/Skeleton",
    tags: ["acceptance"],
    component: Skeleton,
} satisfies Meta<typeof Skeleton>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A stand-in for content that has not arrived: it takes the size it is given and says nothing. */
export const Placeholder: Story = {
    render: () => <Skeleton className="h-4 w-48" data-testid="placeholder" />,
    play: async ({ canvas }) => {
        await expect(canvas.getByTestId("placeholder")).toBeVisible();
    },
};
