/** The ports test layers run the apps on, apart from the ones `bun run dev` uses, so both can run at once. */
export const testPorts = { httpServer: 4200, web: 5180 } as const;
