# Implementation Plan: Mindroot Bento-Grid Dashboard & Visual Elevation

### Task Type
- [x] Frontend (UI/UX Architecture, Layouts, Design System)
- [ ] Backend
- [ ] Fullstack

---

### Technical Solution
Transform the Mindroot student and teacher portal from a conventional flat-box layout into a high-polish, modern EdTech application inspired by Apple, Linear, and Maven design paradigms. The overhaul executes across three synchronized layers:
1. **Design Tokens & Theme Elevation (`src/index.css`)**: Elevate dark mode from muted slate to an Obsidian Cyber theme (`#090A10` background, `#11131E` elevated surfaces, `rgba(255,255,255,0.08)` borders) with vibrant dual-tone accents: Electric Indigo (`#6366F1`) and Neon Mint (`#10B981`).
2. **Bento-Grid Dashboard Architecture (`src/pages/Dashboard.tsx` + components)**: Replace the vertically stacked, flat rows with an asymmetric 4-column Bento Box Grid:
   - **Hero Tile (2x2 span)**: High-contrast gradient card displaying the immediate next lecture countdown, pulsing live indicator, participant avatars, and 1-click room entry.
   - **Daily Streak Flame Card (1x1 span)**: Unbury the 7-day study streak from hidden tooltips into an active, gamified card with daily status dots and instant "+15 Tokens" reward claim.
   - **Token Wallet & Trust Score (1x1 span)**: Real-time token balance, quick top-up shortcut, and verified peer trust rating with badge.
   - **Hours Learned vs. Taught Progress (2x1 span)**: Dual-tone visual progress bar tracking weekly learning/teaching balance against personal goals.
   - **Quick Actions Strip (Full width)**: Floating pill shortcuts for instant actions (`Find Mentor`, `Create Room`, `Ask Question`, `Daily Notes`).
3. **Marketplace Mentor Card Elevation (`src/pages/Marketplace.tsx`)**: Elevate mentor cards with category-coded subject chips (AI = Indigo, Web = Cyan, Design = Amber, Academics = Emerald), prominent verified checkmark shields, 3D hover scale (`hover:-translate-y-1 hover:shadow-lg`), and clean rate pills.

---

### Implementation Steps

#### Phase 1: Theme Elevation & Bento Utility Tokens (`src/index.css`)
- Deepen dark mode base variables: `--bg: #090A10`, `--surface: #11131E`, `--surface-2: #191C2C`, `--border: #23273B`.
- Add bento-card utility classes with subtle gradient border highlights, backdrop filters, and hover micro-transitions.
- Ensure light mode retains clean off-white canvas (`#F8FAF9`) with crisp boundaries and 4.5:1 WCAG contrast.

#### Phase 2: Bento Grid Modular Components (`src/components/dashboard/`)
- Create `src/components/dashboard/bento/NextSessionBentoCard.tsx`:
  - Renders when sessions exist or shows inspirational "Book Next Peer Exchange" prompt.
  - Includes dynamic live indicator (`animate-ping`), countdown timer, and high-affordance CTA.
- Create `src/components/dashboard/bento/StreakBentoCard.tsx`:
  - Extracts weekly streak days directly onto the card face (no hover required).
  - Displays flame icon (`local_fire_department`), current streak count, and token claim button.
- Create `src/components/dashboard/bento/MetricsBentoCard.tsx`:
  - Visual breakdown of Hours Learned, Hours Taught, and Token Balance.
- Create `src/components/dashboard/bento/QuickActionsBar.tsx`:
  - 4 high-frequency action pills with keyboard accelerators.

#### Phase 3: Dashboard Integration & Responsiveness (`src/pages/Dashboard.tsx`)
- Refactor the main layout container to utilize CSS Grid: `grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4`.
- Maintain full compatibility with `OnboardingChecklistCard`, `pendingRequestsForMe` banner, and `SuggestedPeersCard`.
- Ensure mobile screens gracefully reflow from 4-column Bento to stacked 1-column cards with touch target sizes ≥ 44px.

#### Phase 4: Marketplace Card Modernization (`src/pages/Marketplace.tsx`)
- Update mentor cards with:
  - Subject category color tags.
  - Floating verified identity shields.
  - Hover translation and glow borders.
  - Retain uniform heights (`min-h-[2.5rem]`) established in previous milestone.

#### Phase 5: Verification & Acceptance Suites
- Run `npx tsc -b --noEmit` and `npm run build`.
- Execute full Playwright regression suites:
  - `e2e/marketplace_search_and_book.spec.ts`
  - `e2e/role_adaptive_navigation.spec.ts`
  - `e2e/upi_payment_qr_fallback.spec.ts`
  - `e2e/feedback_verified_peers.spec.ts`
- Vault sync and audit log update.

---

### Key Files

| File | Operation | Description |
| :--- | :--- | :--- |
| `src/index.css` | Modify | Update semantic dark mode tokens and add bento-card CSS utilities |
| `src/components/dashboard/bento/NextSessionBentoCard.tsx` | Create | Dynamic 2x2 hero card for next lecture countdown and room entry |
| `src/components/dashboard/bento/StreakBentoCard.tsx` | Create | 1x1 gamification card with 7-day study streak dots and bonus claims |
| `src/components/dashboard/bento/MetricsBentoCard.tsx` | Create | 2x1 visual metrics card with hours learned vs taught |
| `src/components/dashboard/bento/QuickActionsBar.tsx` | Create | High-frequency navigation pills for instant study actions |
| `src/pages/Dashboard.tsx` | Modify | Assemble Bento Grid layout and wire state handlers |
| `src/pages/Marketplace.tsx` | Modify | Modernize mentor cards with category-coded tags and verified shields |

---

### Risks and Mitigation

| Risk | Mitigation |
| :--- | :--- |
| Mobile layout overflow on narrow viewports (< 375px) | Implement mobile-first CSS grid (`grid-cols-1 md:grid-cols-2 lg:grid-cols-4`) and test with Playwright viewport 360x780 |
| Streak claim state out-of-sync with backend API | Maintain existing `handleClaimStreakReward` hook and local storage persistence |
| Regression in existing tests targeting `Dashboard` selectors | Retain existing data-testids (`data-testid="streak-tracker-container"`, etc.) within the new Bento cards |

---

### Verification Strategy
1. **Static Analysis**: `npx tsc -b --noEmit` &rarr; 0 errors.
2. **Production Bundle**: `npm run build` &rarr; 0 errors.
3. **End-to-End Tests**: Run all 4 primary acceptance suites via Playwright (13+ tests).
4. **Visual Screenshots**: Capture desktop and mobile screenshots of the new Bento Dashboard for living docs.
