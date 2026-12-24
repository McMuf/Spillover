import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

// Vitest globals are off, so Testing Library cannot register its own cleanup.
afterEach(cleanup);

// The test browser has no screen to ask about: every media question is answered with no.
if (typeof window !== "undefined") window.matchMedia ??= (media: string) => ({ media, matches: false }) as MediaQueryList;
