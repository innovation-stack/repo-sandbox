import type { StorybookConfig } from "@storybook/react-vite";
import tailwindcss from "@tailwindcss/vite";
import { mergeConfig } from "vite";

const config: StorybookConfig = {
    framework: "@storybook/react-vite",
    stories: ["../src/**/*.mdx", "../src/**/*.stories.tsx"],
    addons: ["@storybook/addon-a11y", "@storybook/addon-vitest", "@storybook/addon-themes", "@storybook/addon-docs"],
    viteFinal: (vite) => mergeConfig(vite, { plugins: [tailwindcss()] }),
};

export default config;
