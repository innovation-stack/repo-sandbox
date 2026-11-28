import { useState } from "react";
import { durations, easings } from "../styles/theme-source";
import { buttonClass, Page, TokenName } from "./foundations";

/** The three movements, each with the classes that take its duration and easing and the case it is for. */
const movements = [
    {
        name: "Quick",
        duration: "motion-duration-quick",
        easing: "motion-ease-out",
        className: "duration-(--motion-duration-quick) ease-(--motion-ease-out)",
        use: "Hover, focus and press on a control.",
    },
    {
        name: "Standard",
        duration: "motion-duration-standard",
        easing: "motion-ease-out",
        className: "duration-(--motion-duration-standard) ease-(--motion-ease-out)",
        use: "A layer opening from a control: a menu or a tooltip.",
    },
    {
        name: "Slow",
        duration: "motion-duration-slow",
        easing: "motion-ease-in-out",
        className: "duration-(--motion-duration-slow) ease-(--motion-ease-in-out)",
        use: "A region that moves: the navigation folding, a window over the page.",
    },
] as const;

/**
 * A token's value, read from theme.css.
 * @param tokens the tokens to look in
 * @param name which one
 * @returns its value, or an empty string when there is none
 */
const valueOf = (tokens: readonly { readonly name: string; readonly value: string }[], name: string) =>
    tokens.find((token) => token.name === name)?.value ?? "";

/**
 * Each movement with its duration, easing and the case it is for, and a dot that plays it.
 * @returns the motion page
 */
export function Motion() {
    const [played, setPlayed] = useState(false);
    return (
        <Page title="Motion">
            <p className="max-w-3xl text-sm text-muted-foreground">
                A person who asks the system for less motion sees none of these: each dot jumps to its place.
            </p>
            <button
                type="button"
                className={buttonClass}
                onClick={() => {
                    setPlayed((was) => !was);
                }}
            >
                Play the movements
            </button>
            <ul className="flex flex-col gap-spacing-xl">
                {movements.map((movement) => (
                    <li key={movement.name} className="flex flex-col gap-spacing-xs">
                        <h2 className="text-xl font-semibold">{movement.name}</h2>
                        <p className="text-sm">
                            <TokenName name={movement.duration} /> {valueOf(durations, movement.duration)},{" "}
                            <TokenName name={movement.easing} /> {valueOf(easings, movement.easing)}
                        </p>
                        <p className="text-sm text-muted-foreground">{movement.use}</p>
                        <div aria-hidden="true" className="h-6 w-56 rounded-surface bg-muted">
                            <span
                                className={`block size-6 rounded-surface bg-primary transition-transform ${movement.className} ${played ? "translate-x-32" : ""}`}
                            />
                        </div>
                    </li>
                ))}
            </ul>
        </Page>
    );
}
