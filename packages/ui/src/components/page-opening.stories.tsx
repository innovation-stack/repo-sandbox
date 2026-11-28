import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect } from "storybook/test";
import { PageOpening } from "./page-opening";

const meta = {
    title: "Frame/Page opening",
    tags: ["acceptance"],
    component: PageOpening,
    args: { title: "Orders" },
} satisfies Meta<typeof PageOpening>;

export default meta;
type Story = StoryObj<typeof meta>;

export const TitleOnly: Story = {
    play: async ({ canvas }) => {
        await expect(canvas.getByRole("heading", { level: 1, name: "Orders" })).toBeVisible();
        await expect(canvas.queryByRole("list")).toBeNull();
        await expect(canvas.getByRole("heading").parentElement?.childElementCount).toBe(1);
    },
};

export const LabelAndSummary: Story = {
    args: { label: "Overview", summary: "How orders reach the shop" },
    play: async ({ canvas }) => {
        await expect(canvas.getByText("Overview")).toBeVisible();
        await expect(canvas.getByText("How orders reach the shop")).toBeVisible();
    },
};

export const FourSections: Story = {
    args: {
        label: "Overview",
        summary: "How orders reach the shop",
        sections: ["Intake", "Packing", "Shipping", "Returns"],
    },
    play: async ({ canvas }) => {
        await expect(canvas.getAllByRole("listitem").map((section) => section.textContent)).toEqual([
            "Intake",
            "Packing",
            "Shipping",
            "Returns",
        ]);
    },
};

export const ThreeSections: Story = {
    args: { sections: ["Carriers", "Rates", "Tracking"] },
    play: async ({ canvas }) => {
        await expect(canvas.queryByRole("list")).toBeNull();
    },
};

export const LongText: Story = {
    args: {
        label: "A label that runs long enough to need more than one line in a narrow window",
        title: "A title that runs long enough to wrap onto a second line in a narrow window",
        summary:
            "A summary line that is far longer than one line should be, to show that the opening wraps instead of scrolling sideways.",
    },
};
