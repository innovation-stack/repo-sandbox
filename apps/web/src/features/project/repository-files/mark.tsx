import { CircleMinus, CircleX } from "lucide-react";

/**
 * The mark of an excluded line, or a line covered by an excluded folder: a red circle with a cross. It is a signal and
 * not a control, so the line says the same in words for a screen reader.
 * @returns the icon
 */
export function ExcludedMark() {
    return <CircleX aria-hidden="true" className="size-4 shrink-0 text-destructive" />;
}

/**
 * The mark of a folder that holds something excluded and is not excluded itself: the red circle with a minus.
 * @returns the icon
 */
export function PartlyExcludedMark() {
    return <CircleMinus aria-hidden="true" className="size-4 shrink-0 text-destructive" />;
}
