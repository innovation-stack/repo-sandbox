import type { UserConfig } from "@commitlint/types";

const config: UserConfig = {
    extends: ["@commitlint/config-conventional"],
    plugins: [
        {
            rules: {
                "no-claude": ({ raw }) => [
                    !/claude/i.test(raw),
                    "a commit message never names claude: no trailer, no prefix, no mention",
                ],
            },
        },
    ],
    rules: { "no-claude": [2, "always"] },
};

export default config;
