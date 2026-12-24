/// <reference types="vite/client" />

declare const __COMMIT__: string;
declare const __COUNTER__: string;
/** The server that reads hunches with an AI, or "" when fixed rules read them. */
declare const __HUNCH__: string;
/** Where picks are kept, or null when this site has no sign-in. */
declare const __PICKS__: import("./lib/picksConfig").PicksConfig | null;
/** How many people were on each side of each claim when the site was built. */
declare const __SIDES__: import("./lib/picksConfig").Sides;
/** The number of visits when the site was built, such as 1,234, or null when not known. */
declare const __VISITS__: string | null;
