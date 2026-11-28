import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect } from "storybook/test";
import { Trail, TrailCurrent, TrailStep } from "./trail";

const meta = {
    title: "Frame/Trail",
    tags: ["acceptance"],
    component: Trail,
} satisfies Meta<typeof Trail>;

export default meta;
type Story = StoryObj<typeof meta>;

export const OneStep: Story = {
    args: { children: <TrailCurrent>RepoSandbox</TrailCurrent> },
    play: async ({ canvas }) => {
        await expect(canvas.getAllByRole("listitem")).toHaveLength(1);
        await expect(canvas.queryByRole("link")).toBeNull();
        await expect(canvas.getByText("RepoSandbox")).toHaveAttribute("aria-current", "page");
    },
};

export const ThreeSteps: Story = {
    args: {
        children: (
            <>
                <TrailStep href="#repo-sandbox">RepoSandbox</TrailStep>
                <TrailStep href="#orders">Orders</TrailStep>
                <TrailCurrent>Shipping</TrailCurrent>
            </>
        ),
    },
    play: async ({ canvas }) => {
        await expect(canvas.getAllByRole("listitem")).toHaveLength(3);
        await expect(canvas.getAllByRole("link")).toHaveLength(2);
        await expect(canvas.getByText("Shipping")).toHaveAttribute("aria-current", "page");
    },
};

export const LinkAsLastStep: Story = {
    args: {
        children: (
            <>
                <TrailStep href="#repo-sandbox">RepoSandbox</TrailStep>
                <TrailStep href="#projects" separator={false}>
                    Projects
                </TrailStep>
            </>
        ),
    },
    play: async ({ canvas }) => {
        await expect(canvas.getAllByRole("link")).toHaveLength(2);
        await expect(canvas.getAllByText("/")).toHaveLength(1);
    },
};

export const LongNames: Story = {
    args: {
        children: (
            <>
                <TrailStep href="#repo-sandbox">RepoSandbox</TrailStep>
                <TrailStep href="#long">
                    A place whose name is long enough to push the trail onto a second line
                </TrailStep>
                <TrailStep href="#longer">Another place with a long name of its own</TrailStep>
                <TrailCurrent>The place being read, which also has a long name</TrailCurrent>
            </>
        ),
    },
};
