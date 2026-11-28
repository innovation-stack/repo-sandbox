import { CircleAlert, CircleCheck, Info, TriangleAlert } from "lucide-react";
import { useState } from "react";
import { buttonClass, Page, Part } from "./foundations";

/** The four severities of a brief message, each with its icon; only an error has a colour of its own. */
const severities = [
    { word: "Success", Icon: CircleCheck, tone: "", message: "Project created." },
    { word: "Warning", Icon: TriangleAlert, tone: "", message: "Two parts have no owner." },
    { word: "Error", Icon: CircleAlert, tone: "text-destructive", message: "The project was not created. Try again." },
    { word: "Information", Icon: Info, tone: "", message: "The analysis continues in the background." },
] as const;

type Severity = (typeof severities)[number];

/**
 * A severity told in words, with its icon.
 * @param props the severity
 * @param props.severity which one
 * @param props.small whether it sits beside the smallest text, with the small icon
 * @returns the word and its icon
 */
function SeverityWord({ severity, small = false }: { readonly severity: Severity; readonly small?: boolean }) {
    return (
        <span className={`inline-flex items-center gap-spacing-3xs font-medium ${severity.tone}`}>
            <severity.Icon aria-hidden="true" className={small ? "size-3" : "size-4"} />
            {severity.word}
        </span>
    );
}

/**
 * A brief message as it looks after an action.
 * @param props the severity
 * @param props.severity which one
 * @returns the severity word and the message in one box on the raised level
 */
function MessageBox({ severity }: { readonly severity: Severity }) {
    return (
        <p
            className="flex max-w-xl items-center gap-spacing-xs rounded-surface border border-border bg-popover p-spacing-md text-sm text-popover-foreground"
            style={{ boxShadow: "var(--shadow-elevation-2)" }}
        >
            <SeverityWord severity={severity} />
            <span>{severity.message}</span>
        </p>
    );
}

/**
 * Four buttons that each show one severity of message in a live region, the way a screen shows it after an action:
 * a status region announces politely, an alert region at once, and both exist before the message enters them.
 * @returns the buttons and the two regions
 */
function TryAMessage() {
    const [shown, setShown] = useState<Severity | undefined>(undefined);
    return (
        <div className="flex flex-col gap-spacing-md">
            <div className="flex flex-wrap gap-spacing-xs">
                {severities.map((severity) => (
                    <button
                        key={severity.word}
                        type="button"
                        className={buttonClass}
                        onClick={() => {
                            setShown(severity);
                        }}
                    >
                        Show {severity.word}
                    </button>
                ))}
            </div>
            <div role="status">
                {shown === undefined || shown.word === "Error" ? null : <MessageBox severity={shown} />}
            </div>
            <div role="alert">{shown?.word === "Error" ? <MessageBox severity={shown} /> : null}</div>
        </div>
    );
}

/** A navigation sample: each entry with the severity count it carries, if any. */
const entries = [
    { name: "Projects", severity: undefined, count: 0 },
    { name: "Runs", severity: severities[2], count: 3 },
    { name: "Questions", severity: severities[1], count: 2 },
    { name: "Notes", severity: severities[3], count: 1 },
] as const;

/** A list sample: each row with the severity it reports. */
const listRows = [
    { name: "Billing", severity: severities[2], text: "The analysis stopped." },
    { name: "Checkout", severity: severities[1], text: "Two parts have no owner." },
    { name: "Catalogue", severity: severities[0], text: "The analysis is complete." },
    { name: "Returns", severity: severities[3], text: "The analysis continues." },
] as const;

/**
 * A brief message after an action, a count on a navigation entry and a row in a list, each with its severity in words.
 * @returns the brief messages page
 */
export function BriefMessages() {
    return (
        <Page title="Brief messages">
            <Part title="After an action">
                <div className="flex flex-col gap-spacing-md">
                    {severities.map((severity) => (
                        <MessageBox key={severity.word} severity={severity} />
                    ))}
                </div>
                <TryAMessage />
            </Part>
            <Part title="On a navigation entry">
                <nav aria-label="Sample navigation" className="w-60">
                    <ul className="flex flex-col rounded-surface border border-border bg-card p-spacing-2xs text-card-foreground">
                        {entries.map((entry) => (
                            <li key={entry.name} className="flex items-center justify-between p-spacing-xs text-sm">
                                <span>{entry.name}</span>
                                {entry.severity === undefined ? null : (
                                    <span className="inline-flex items-center gap-spacing-3xs rounded-control bg-secondary px-spacing-xs py-spacing-3xs text-xs text-secondary-foreground">
                                        <SeverityWord severity={entry.severity} small />
                                        {entry.count}
                                    </span>
                                )}
                            </li>
                        ))}
                    </ul>
                </nav>
            </Part>
            <Part title="In a list row">
                <ul className="flex max-w-xl flex-col rounded-surface border border-border bg-card text-card-foreground">
                    {listRows.map((row) => (
                        <li
                            key={row.name}
                            className="flex items-center gap-spacing-md border-b border-border p-spacing-xs text-sm last:border-b-0"
                        >
                            <span className="w-28 shrink-0">
                                <SeverityWord severity={row.severity} />
                            </span>
                            <span className="font-medium">{row.name}</span>
                            <span className="text-muted-foreground">{row.text}</span>
                        </li>
                    ))}
                </ul>
            </Part>
        </Page>
    );
}
