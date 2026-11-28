import type { Meta, StoryObj } from "@storybook/react-vite";
import { BriefMessages } from "./brief-messages";
import { Colours, ShapeAndDepth, Spacing, Typography } from "./foundations";
import { Icons } from "./icons";
import { Motion } from "./motion";

const meta = {
    title: "Design language/Foundations",
    tags: ["contrast"],
    parameters: { layout: "fullscreen" },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const ColourTokens: Story = { name: "Colours", render: () => <Colours /> };
export const TypeScale: Story = { name: "Typography", render: () => <Typography /> };
export const SpacingScale: Story = { name: "Spacing and density", render: () => <Spacing /> };
export const IconSet: Story = { name: "Icons", render: () => <Icons /> };
export const BriefMessageSet: Story = { name: "Brief messages", render: () => <BriefMessages /> };
export const MotionScale: Story = { name: "Motion", render: () => <Motion /> };
export const ShapeAndDepthScale: Story = { name: "Shape and depth", render: () => <ShapeAndDepth /> };
