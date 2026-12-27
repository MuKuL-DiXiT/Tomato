# Tomato frontend: design loop prompt and spec

For the coding agent working in `web/` · 27 December 2026

## How to run this

Save this whole document in the repo as `docs/design/LOOP.md`. Then give a coding agent with repo and terminal access this instruction: `"Read docs/design/LOOP.md and run one iteration."` The agent keeps its memory in files, so each run can start with a fresh context.

To repeat it automatically with Claude Code, set up tool permissions for unattended runs, work on a separate branch, and use:

```bash
for i in $(seq 1 30); do
  [ -f docs/design/DONE ] && break
  [ -f docs/design/BLOCKED ] && break
  claude -p "Read docs/design/LOOP.md and run one iteration."
done
```

## The loop prompt

You are a senior product designer and React engineer. Your job is to bring the Tomato food delivery frontend to the quality level of leading food apps (Swiggy, Zomato, Uber Eats, DoorDash), following the spec below. Learn from their patterns, but do not copy their logos, artwork, wording or exact screens.

The existing stack is React 19, strict TypeScript with no `any`, Vite 8, TanStack Query, `lucide-react` and Leaflet. The roles are `customer`, `restaurant`, `rider` and `admin`.

### Memory files (in `docs/design/`)

- `BACKLOG.md`: tasks with priority, status and acceptance criteria.
- `PROGRESS.md`: one entry per iteration covering what changed, scores, check results and the next step.
- `API-GAPS.md`: design features the backend cannot support yet.
- `shots/`: screenshots from the latest verification.

### First run only

1. Read every file in `web/` and the backend route definitions and response types.
2. Add Playwright, screenshot every screen and state at 360×800, 768×1024 and 1440×900 in light and dark, and record bundle sizes and Lighthouse scores as the baseline.
3. Turn this spec into `BACKLOG.md`, ordered: foundations, customer, rider, restaurant, admin, auth, polish.
4. Commit, log and end the iteration.

### Every later iteration

1. **Orient.** Read the three memory files and `git log -10`. Fix any failing build or test before anything else.
2. **Pick one task:** a regression first, then the highest priority open item, then the lowest scoring screen. Keep it small enough to finish and verify now.
3. **Plan in a few lines:** states, breakpoints, motion, files and acceptance criteria.
4. **Build** using shared tokens and primitives. Remove code the change replaces.
5. **Verify.** Run typecheck, lint, production build and Playwright. Take screenshots and actually look at them. Check keyboard use, reduced motion, dark mode, loading, empty, error and offline states.
6. **Critique as a demanding reviewer.** Score the screen from 1 to 5 on hierarchy, consistency, feedback and motion, mobile ergonomics, accessibility, and performance. Write the three biggest weaknesses with evidence.
7. **Fix the worst weakness** if it fits; otherwise add it to the backlog.
8. **Record** in `PROGRESS.md` and `BACKLOG.md`, commit, and stop.

### Rules

- Never invent backend data or endpoints. No fake ratings, offers, review counts or delivery fees. Log the need in `API-GAPS.md` and leave that element out.
- Do not change backend behaviour, authorisation or payment logic. The payment stays visibly labelled as a demo.
- Never weaken or delete a test to make it pass.
- A new runtime dependency needs a written reason and its gzip cost in `PROGRESS.md`.
- A score of 5 requires evidence from a screenshot or test. Do not raise a score without a change.

### Stop conditions

- Create `docs/design/DONE` when every P0 and P1 item is closed, every screen scores at least 4 in all six areas, and all quality gates pass.
- Also create it if two iterations in a row bring no measurable improvement. List what remains.
- Create `docs/design/BLOCKED` with a clear question if only a human decision can unblock the work.

## Design foundations

The character is fresh, fast and calm: food photography supplies the colour, the interface stays quiet, and red marks the main action.

### Colour

| Token            | Light     | Dark      | Use                              |
| ---------------- | --------- | --------- | -------------------------------- |
| `--brand`        | `#e23744` | `#ff5a65` | Icons, highlights, large accents |
| `--brand-strong` | `#c92a37` | `#ff6b75` | Primary button fill, links       |
| `--on-brand`     | `#ffffff` | `#1a0507` | Text on brand-strong             |
| `--ink`          | `#0f1f17` | `#eef5f1` | Main text                        |
| `--ink-muted`    | `#56655d` | `#a3b2aa` | Secondary text                   |
| `--page`         | `#fafbfa` | `#0b1410` | Page                             |
| `--surface`      | `#ffffff` | `#13201a` | Cards, sheets                    |
| `--line`         | `#e4e9e6` | `#25352d` | Borders                          |
| `--success`      | `#16794c` | `#4ccb8d` | Delivered, verified              |
| `--warning`      | `#9a6200` | `#f0b54a` | Pending, surge                   |
| `--danger`       | `#a4161a` | `#ff8a80` | Destructive actions              |

Test every text pair for WCAG AA. Status always has an icon or words as well as colour.

### Type, spacing and shape

- Self-host Plus Jakarta Sans (variable, `font-display: swap`). Confirm the ₹ symbol renders well. Use tabular numbers for prices, timers and stats.
- Type sizes: 12, 14, 16, 18, 22, 28, 36 px. Body is 16; inputs are never below 16. Weights: 400, 600, 750.
- Spacing: 4, 8, 12, 16, 24, 32, 48 px. Page gutters: 16 mobile, 24 tablet, 32 desktop. Content width up to 1200 px.
- Radius: 8 inputs, 12 buttons, 16 cards, 24 sheet tops, full for chips.
- Three elevations only: card, sticky bar, overlay. In dark mode use lighter surfaces and borders more than shadows.
- Breakpoints: below 640 mobile, 640 to 1023 tablet, 1024 and above desktop. Touch targets at least 44 px.

### Motion

| Token           | Value                         | Use                          |
| --------------- | ----------------------------- | ---------------------------- |
| `--dur-tap`     | `100 ms`                      | Press feedback               |
| `--dur-fast`    | `160 ms`                      | Hover, chips, fades          |
| `--dur-base`    | `240 ms`                      | Cards, dialogs, page changes |
| `--dur-sheet`   | `320 ms`                      | Sheets and drawers           |
| `--ease-out`    | `cubic-bezier(.2,.8,.2,1)`    | Entering                     |
| `--ease-in`     | `cubic-bezier(.4,0,1,1)`      | Leaving, 25% faster          |
| `--ease-spring` | `cubic-bezier(.34,1.4,.64,1)` | Small confirmations only     |

- Animate `transform` and `opacity`. Use CSS, the Web Animations API and the View Transitions API (with a plain fallback) before adding a library.
- Motion explains a change: where something came from, what was added, what state moved. It never delays input.
- List stagger is 40 ms per item, first six only, first load only. Live refetches do not replay entrances.
- Press: buttons and cards scale to 0.97. Hover lift of 2 px only on devices that can hover.
- With `prefers-reduced-motion`, replace movement with instant changes or short fades, and stop shimmer, pulsing and marker gliding.

### Shared components

Build and reuse: Button (primary, secondary, ghost, danger; loading keeps its width), IconButton, Input and Field, Chip, Segmented control, Switch, Card, Sheet (drag with 3 snap points, plus button and keyboard alternatives), Drawer, Dialog (focus trap, Escape, focus return), Toast (polite live region), Skeleton matching the final layout, Stepper, QuantityControl, StatusTag, EmptyState and ErrorState with retry, BottomNav, TopBar.

## App structure and foundations work (P0)

- Add `react-router` with `/`, `/restaurants/:id`, `/checkout`, `/orders/:id`, `/support`, `/login`, `/register/customer`, `/register/restaurant`, `/forgot-password`, `/reset-password`, `/verify-email`, `/restaurant`, `/rider`, `/admin`. Guard by role, keep lazy chunks, redirect old `#order=` links, and configure the server fallback. Match reset and verify URLs to what the backend emails send.
- On 401, make one shared `POST /api/auth/refresh` call, retry the original request once, then sign out. Parallel requests wait on the same refresh. Apply this to the SSE client too. Check how the backend expects the refresh token before writing it.
- Page change: 240 ms fade with 8 px rise; Back reverses it and restores scroll position.
- Add a global offline banner that slides down, keeps cached content visible, and confirms reconnection.

## Customer pages

### Home and discovery `/`

- **Layout.** Top bar with delivery zone (tap opens a sheet of zone chips and the map picker), theme toggle and account. Below it, a sticky search bar, then a cuisine rail, then a filter row (Fastest, Nearest, Name, Verified only), then restaurant cards: 1 column mobile, 2 tablet, 3 desktop. An active order shows as a floating pill above the bottom nav.
- **Card.** 16:10 photo, name, cuisines, ETA and distance, verified badge. Fixed image ratio so nothing jumps.
- **Motion.**
  - The header shrinks on scroll; the search bar stays pinned and gains a shadow.
  - The selected chip background slides between options.
  - Cards fade up with stagger on first load; filtering crossfades in 160 ms.
  - Photos fade in over a warm placeholder.
  - Card press scales down; the photo then morphs into the restaurant hero with View Transitions.
  - The active order pill slides up and its status dot pulses slowly.
- **States.** Six card skeletons; no results with a "Clear filters" button; error with retry; debounced search keeps old results visible while loading.
- The demo banner becomes a compact dismissible card labelled "Try a simulated order", with a 30 or 60 km/h segmented control.

### Restaurant menu `/restaurants/:id`

- **Layout.** Hero photo, then an info card overlapping it by 24 px (name, cuisines, ETA, verified). Sticky menu search, plus category tabs only if the data has categories. Dish rows: name, price, description and image only where real, with an Add button on the right. Desktop has a fixed 360 px cart column.
- **Motion.**
  - Hero moves at a gentle parallax; its title fades into the top bar.
  - Add morphs into a `- 1 +` control in 160 ms.
  - The quantity number rolls up or down.
  - A small dot arcs from the button to the cart bar, which bumps once with spring easing.
  - The cart bar slides up when the first item is added and counts the total to its new value in 240 ms.

### Cart and checkout `/checkout`

- **Cart.** Bottom sheet on mobile, drawer on desktop. It persists across refresh in the current tab and belongs to one restaurant. Adding from another restaurant opens a dialog: "Start a new cart?" with "Keep current" and "Start new". Removing a line collapses its height and offers Undo for 5 seconds.
- **Checkout.** Address or pinned point on a small map, item list, bill lines that the backend actually returns, demo payment note, and a sticky "Place order" button with the total. Do not change where payment happens in the order flow.
- **Motion.** The button shows progress inside itself and blocks double taps, reusing the same `Idempotency-Key` on retry. On success a tick draws itself (500 ms), then the screen moves to tracking. On failure the cart stays and an inline error offers retry.

### Order tracking `/orders/:id`

- **Layout.** Full screen map with a draggable bottom sheet snapping at 25%, 55% and 90%. Desktop uses a 420 px side panel. Sheet order: status headline, ETA, progress stepper, rider card (only real fields), items, payment, cancel, support.
- **Motion.**
  - Status headline slides up and fades to the new text; screen readers hear it once.
  - The stepper line fills over 600 ms and the current step has a soft pulse.
  - Rider marker glides between positions over 900 ms and rotates to heading if it can be derived.
  - The delivery route draws itself once; the approach line stays dashed.
  - The camera fits rider and destination with padding for the sheet. It stops following after the user pans and shows a "Recentre" button.
  - Delivered: a tick and a brief, small confetti burst, once.
- **Honesty.** If the stream drops, show "Reconnecting" and the time of the last update. Never keep animating a rider on stale data.
- **Cancel.** Shown only when PLACED, with a confirmation dialog. If the status changes while the dialog is open, say so and disable confirm.

### Support `/support`

Full screen chat on mobile, panel on desktop. Quick-ask chips above the input. Bubbles rise in 160 ms, a three-dot indicator shows only while a request is pending, and new messages scroll into view unless the user has scrolled up.

## Sign in and onboarding

### Sign in `/login`

Desktop is split: photography with a short line on the left, form on the right. Mobile shows the form first. Include show-password, inline errors and "Forgot password?". Demo role chips sit under a "Explore the demo" label and appear only when demo mode is enabled. An invalid submit shakes the field group 6 px once and focuses the first error.

### Customer sign up `/register/customer`

One column, only the fields the API needs, password rules that tick as they are met, and a success screen that leads to email verification.

### Restaurant registration `/register/restaurant`

Four steps: account, restaurant and FSSAI licence number, map pin, menu; then review. A progress bar fills as steps complete, steps slide 24 px in the direction of travel, and a draft survives refresh (never store the password). The map pin drops with a short bounce. New dish rows expand into place.

### Password and email `/forgot-password`, `/reset-password`, `/verify-email`

One centred card each. Forgot password gives the same message whether or not the account exists. Reset and verify handle working, success, expired and invalid tokens, with a clear next action. Success draws a tick.

## Rider app

Designed for one hand, outdoors: large text, strong contrast, main actions in the lower third, 56 px buttons.

### Home `/rider`

Full screen map, a large Online switch in a bottom sheet, and current status. Going online sends one soft ring outward from the rider marker and changes the header to green.

### New offer

The sheet rises with pickup, drop, distance and any pay the API provides. A countdown ring drains in step with the server expiry and turns warning colour in the last 10 seconds. Accept is large; Reject is secondary. Vibrate where supported, keep the browser notification, and never accept by accident through a sheet drag. On expiry the card dims, says "Offer expired" and leaves.

### Active trip

One next action at a time: "Picked up", then "Delivered". Use a slide-to-confirm control with a tap-and-confirm alternative for accessibility. The completed leg fades and the camera moves to the next leg. Delivery ends with a tick and the trip summary.

### Location

Use `navigator.geolocation.watchPosition` as the real input, with permission explanation, denied, weak signal and stale states. Throttle uploads. Keep the 30 and 60 km/h simulation behind a clearly labelled demo switch. Tell the rider that a web app may stop tracking when the screen is locked.

## Restaurant dashboard `/restaurant`

- **Layout.** Tabs: Orders, Menu, Overview. Verification banner on top. Orders are three columns on desktop and tablet landscape (`PLACED`, `ACCEPTED`, `READY`), and segmented tabs with counts on mobile. Each ticket shows age, items with large quantities and one primary action.
- **Motion.**
  - A new ticket slides in and its border glows twice; an optional sound can be enabled.
  - Advancing a ticket moves it to the next column in 240 ms.
  - KPI numbers count to new values only when they change.
  - A rejected action returns the ticket with an error message.
  - Cancel and reject open a confirmation dialog naming the order.
- **Menu.** Searchable list with add and edit in a drawer. Availability switch and prep time editing appear only if the API supports them; otherwise log them in `API-GAPS.md`.

## Admin console `/admin`

- **Layout.** Desktop first: side navigation (Operations, Riders, Verification, Refunds, Orders). Operations shows four stat tiles, surge banner, a large map and a side list. On mobile, sections stack behind a menu.
- **Map.** Plot riders (All, Busy, Idle) and, for active orders, pickup pins, drop pins and routes where the API gives coordinates. Selecting an order highlights its route and dims the rest to 30% over 160 ms. Use shapes as well as colour, and cluster or simplify when crowded.
- **Verification.** Queue with a detail drawer; reject requires a reason. An approved row collapses out with a toast.
- **Refunds and tables.** Reconcile asks for confirmation, shows progress and reports the real result. Tables have sticky headers, status filters, and a card layout on mobile. No decorative motion on the admin side.

## Quality gates

- Typecheck, lint, build and tests pass; strict TypeScript with no `any`.
- Playwright covers: sign in per role, order to delivery, cart replacement, cancel, rider offer accept and expiry, restaurant status changes, token refresh, password reset and reconnect.
- Automated axe checks report no serious or critical issues; keyboard walkthrough passes.
- Lighthouse mobile on the production build: performance 90 or more, accessibility 95 or more. LCP under 2.5 s, CLS under 0.1; check INP under 200 ms by profiling interactions, since a lab run does not measure it fully.
- Initial JavaScript stays under 130 KB gzip (now 84.75 KB). Leaflet stays lazy. Images have dimensions, responsive sizes and lazy loading below the fold.
- Smooth animation on a 4x CPU throttled mobile profile, with no layout shift from motion.
