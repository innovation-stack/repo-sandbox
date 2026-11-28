import { ChevronRight, FolderKanban, PanelLeft, Plus, Search, Trash2, type LucideIcon } from "lucide-react";
import { Page, Part } from "./foundations";

/** The product's open icon set, by what each icon stands for in a screen. */
const icons: readonly { readonly name: string; readonly Icon: LucideIcon }[] = [
    { name: "Navigation", Icon: PanelLeft },
    { name: "Projects", Icon: FolderKanban },
    { name: "Search", Icon: Search },
    { name: "Add", Icon: Plus },
    { name: "Delete", Icon: Trash2 },
    { name: "Open a level", Icon: ChevronRight },
];

/** The three icon sizes, each with the place it is for. */
const iconSizes = [
    { name: "Small", className: "size-3", use: "Inside a badge or beside a count, next to the smallest text." },
    { name: "Default", className: "size-4", use: "Beside text in a row, a control or a navigation entry." },
    { name: "Large", className: "size-5", use: "Alone in a state's illustration, such as no data or an error." },
] as const;

/**
 * The icon set at each size, with where each size is used.
 * @returns the icons page
 */
export function Icons() {
    return (
        <Page title="Icons">
            <p className="max-w-3xl text-sm text-muted-foreground">
                The product's own open icon set, Lucide, in its one outline style, drawn with one even stroke at every
                size. Every icon below is that set; the size is chosen by the place, never to make an icon fit.
            </p>
            {iconSizes.map((size) => (
                <Part key={size.name} title={size.name}>
                    <p className="max-w-3xl text-sm text-muted-foreground">
                        <code className="font-mono">{size.className}</code>: {size.use}
                    </p>
                    <ul className="flex flex-wrap gap-spacing-xl">
                        {icons.map(({ name, Icon }) => (
                            <li key={name} className="flex w-24 flex-col items-center gap-spacing-xs">
                                <Icon aria-hidden="true" className={size.className} />
                                <span className="text-xs text-muted-foreground">{name}</span>
                            </li>
                        ))}
                    </ul>
                </Part>
            ))}
        </Page>
    );
}
