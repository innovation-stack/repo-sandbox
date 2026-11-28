import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuRadioGroup,
    DropdownMenuRadioItem,
    DropdownMenuTrigger,
} from "@repo-sandbox/ui/components/dropdown-menu";
import { SidebarMenuButton } from "@repo-sandbox/ui/components/sidebar";
import { Monitor, Moon, Sun } from "lucide-react";
import { isTheme, type Theme } from "../../../lib/theme";
import { useTheme } from "../../../lib/theme-provider";
import { useRail } from "./use-rail";

const names: Readonly<Record<Theme, string>> = { light: "Light", dark: "Dark", system: "System" };

/**
 * The foot of the navigation: a button named Theme that opens the three themes, the one in use marked. On the rail only
 * the icon shows, and the button keeps its name.
 * @returns the theme switch
 * @user-journey choose-a-theme
 */
export function ThemeSwitch() {
    const { theme, setTheme } = useTheme();
    const rail = useRail();
    const Icon = theme === "dark" ? Moon : theme === "light" ? Sun : Monitor;
    return (
        <DropdownMenu>
            <DropdownMenuTrigger render={<SidebarMenuButton tooltip="Theme" aria-label={rail ? "Theme" : undefined} />}>
                <Icon />
                <span className="group-data-[collapsible=icon]:hidden">Theme</span>
            </DropdownMenuTrigger>
            <DropdownMenuContent side="right" align="end">
                <DropdownMenuRadioGroup
                    value={theme}
                    onValueChange={(value) => {
                        if (isTheme(value)) {
                            setTheme(value);
                        }
                    }}
                >
                    {Object.entries(names).map(([value, name]) => (
                        <DropdownMenuRadioItem key={value} value={value} closeOnClick>
                            {name}
                        </DropdownMenuRadioItem>
                    ))}
                </DropdownMenuRadioGroup>
            </DropdownMenuContent>
        </DropdownMenu>
    );
}
