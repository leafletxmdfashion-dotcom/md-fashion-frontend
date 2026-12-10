# Report Category Workspaces Implementation Plan

> **For agentic workers:** Inline execution is authorized by the user's request to continue implementation and test the UI as a user.

**Goal:** Keep the live Reports overview first, then replace the report-by-report catalog with seven permission-aware category workspaces containing their related report data, filters, searches, totals, and tables.

**Architecture:** Use the existing report catalog as the source of accessible report metadata and each existing `/reports/:key` endpoint as the source of rows and totals. Add a shared category definition and a category page that queries only reports in the selected category; keep individual report routes available for print and CSV actions.

**Tech Stack:** Next.js 16, React 19, TanStack Query, existing UI components, Recharts and semantic CSS tokens.

**Spec:** User request in the current Codex task; existing `reports-page-design-brief.md` supplies manufacturing context and permissions.

## Global Constraints

- Preserve the reports overview before category navigation.
- Show one destination for each category: Fabric, Production, Stitching, Workers, Quality, Finishing and Management.
- Use existing live report endpoints, permission-filtered catalog and server-calculated totals; do not invent or cross-add incompatible units.
- Preserve date and lot filter semantics and existing per-report print/CSV workflows.
- Keep URL deep links, keyboard navigation, responsive layout and existing app theme.

## Review Focus

- Missing category or unrecognized category slug falls back safely to the overview.
- Users only query reports present in their permission-filtered catalog.
- Mixed units and percentage columns are never aggregated into misleading category KPIs.
- Search-adjusted totals reflect only visible matching rows.
- Category filters and report links remain usable on 375px screens and after browser Back/refresh.

### Task 1: Category navigation

**Files:** `features/reports/lib/report-categories.ts`, `features/reports/components/reports-overview.tsx`, test/helper coverage.

- [x] Define canonical category slugs, labels, icons, copy and ordering; group only reports supplied by the API.
- [x] Replace individual report tiles on the overview with category cards, preserving the overview and an area/report search.
- [x] Test grouping, search matching and category URL generation.

### Task 2: Category report workspace

**Files:** `features/reports/components/reports-category-page.tsx`, `features/reports/components/report-table.tsx`, `features/reports/components/report-section.tsx`, `features/reports/reports-page.tsx`, shared period helper.

- [x] Route `?category=<slug>` to a category workspace while preserving existing `?report=<key>` behavior.
- [x] Query only that category's accessible reports with shared period, season and lot filters.
- [x] Show per-report row search, visible-row KPI totals from declared total columns, complete tables, loading/error/empty states, print, and links to existing CSV report actions.
- [x] Add category navigation and stable Back/deep-link behavior.
- [x] Add category-specific charts using compatible measures and retain the system's visualization tokens.

### Task 3: User walkthrough

**Files:** `e2e/reports.spec.ts` or isolated local browser harness, as supported safely by the environment.

- [x] Walk overview → category → search → report detail → browser Back/refresh; verify category data and recalculated totals.
- [x] Check 1440px and 375px layout, no console errors and no horizontal page overflow.
- [x] Run frontend/backend typechecks and lint; run frontend unit tests.

Database-backed API/E2E tests were not run because their global setup resets the test schema; a separate safe test database was not available. The browser walkthrough used isolated mocked report responses and did not touch the database.
