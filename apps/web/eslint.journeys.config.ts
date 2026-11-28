import { journeyLinks } from "@repo-sandbox/eslint-config/vocabulary";

// The journey links alone, for `journeys:check`: they read other files, so they run with no cache.
export default journeyLinks();
