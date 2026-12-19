# Interactive graph guide

## Where it lives

- Route: `apps/web/app/routes/graph.tsx`
- Graph model and dependency-free force layout: `packages/features/src/graph.ts`
- Filters: `packages/features/src/graph-filters.ts`
- Live route: https://everybodyiscool.com/graph

## Use it

- Turn on Connections map in Tools, then use the Graph link in the main navigation, or a connection's Map link for a focused view.
- Toggle connections, posts, and listings, or search labels.
- Switch between Radial and Free layouts and adjust Spread.
- Drag nodes to pin them. Pins are saved in the browser, but pinning while some items are filtered out currently drops the pins of the hidden items.
- Use List as the keyboard-first reading mode.
- Use Newer and Older when the 100-item graph window has more items.

## Live versus in review

The public app reads the unlocked local vault in the browser. Do not publish screenshots or preview data that show a person's connections, posts, listings, hidden connections, or export contents. Use an empty vault or clearly fictional demo data for review screenshots.

## Verification after graph changes

Run the relevant graph tests and the app build. Check kind filters, label search, Radial and Free layouts, pinning, focused links from Connections, List mode, window paging, reduced motion, and a phone-width viewport.
