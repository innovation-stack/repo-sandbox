import { useCallback, useEffect, useMemo, useRef, useState, type RefObject, type UIEvent } from "react";

/** Rows drawn above and below what is in view, so a quick scroll never shows a gap. */
const overscan = 6;

/**
 * The index of the row that holds a position, by the rows' running offsets.
 * @param offsets where each row starts, then where the last ends
 * @param position a distance from the top
 * @returns the row's index
 */
function rowAt(offsets: readonly number[], position: number): number {
    let low = 0;
    let high = offsets.length - 2;
    while (low < high) {
        const middle = Math.ceil((low + high) / 2);
        if ((offsets[middle] ?? 0) <= position) {
            low = middle;
        } else {
            high = middle - 1;
        }
    }
    return Math.max(0, low);
}

/** What a scrolling list draws, and how to bring a row into view. */
export type Window = {
    readonly onScroll: (event: UIEvent<HTMLDivElement>) => void;
    /** The first and the end of the rows to draw. */
    readonly first: number;
    readonly end: number;
    /** The room to leave above the first and under the last row drawn. */
    readonly before: number;
    readonly after: number;
    /** The most the scrolling region can show at once, which the rows drawn cover. */
    readonly height: number;
    readonly reveal: (index: number) => void;
};

/**
 * The height of the browser window, kept as it is resized: a region never shows more rows than fit in it.
 * @returns the height, in pixels
 */
function useWindowHeight(): number {
    const [height, setHeight] = useState(() => window.innerHeight);
    useEffect(() => {
        const update = () => {
            setHeight(window.innerHeight);
        };
        window.addEventListener("resize", update);
        return () => {
            window.removeEventListener("resize", update);
        };
    }, []);
    return height;
}

/**
 * Draws only the rows in view of a list of rows of known heights, so a level of any width answers at once: the cost of
 * a scroll or a key press is the rows in view, never the rows there are. The region fills the room its parent gives it;
 * no more rows are drawn than the window can show.
 * @param heights the height of each row, in pixels
 * @returns the ref of the scrolling region, then what to draw and how to bring a row into view
 */
export function useWindow(heights: readonly number[]): readonly [RefObject<HTMLDivElement | null>, Window] {
    const viewport = useWindowHeight();
    const ref = useRef<HTMLDivElement | null>(null);
    const [top, setTop] = useState(0);
    const offsets = useMemo(() => {
        const running = [0];
        for (const height of heights) {
            running.push((running.at(-1) ?? 0) + height);
        }
        return running;
    }, [heights]);
    const total = offsets.at(-1) ?? 0;
    const height = Math.min(total, viewport);
    const first = Math.max(0, rowAt(offsets, top) - overscan);
    const end = Math.min(heights.length, rowAt(offsets, top + height) + 1 + overscan);
    const reveal = useCallback(
        (index: number) => {
            const region = ref.current;
            if (region === null) {
                return;
            }
            const start = offsets[index] ?? 0;
            const finish = offsets[index + 1] ?? start;
            if (start < region.scrollTop) {
                region.scrollTop = start;
            } else if (finish > region.scrollTop + region.clientHeight) {
                region.scrollTop = finish - region.clientHeight;
            }
        },
        [offsets],
    );
    return [
        ref,
        {
            onScroll: (event) => {
                setTop(event.currentTarget.scrollTop);
            },
            first,
            end,
            before: offsets[first] ?? 0,
            after: total - (offsets[end] ?? total),
            height,
            reveal,
        },
    ];
}
