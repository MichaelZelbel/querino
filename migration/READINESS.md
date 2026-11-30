# Querino: ready for the TanStack migration

Prepared 2026-08-23 to 2026-08-24 on branch `prep/tanstack-migration`, from
`prompts/library/prepare-app-for-tanstack-migration.md`. Freeze point: tag
`pre-tanstack-baseline` at `eb0650d`.

A production outage was found while taking the baseline, and has since been fixed:
`URGENT-public-pages-are-404.md` has the account. It is closed, and it is the reason
there are two screenshot reference sets here rather than one.

---

## 1. Measurements

These measurements describe the pre-migration checkout.

| What | Command | Result |
|---|---|---|
| Frontend size | `find src -name "*.ts*" \| wc -l` | 309 files, ~50,400 lines |
| Routes | Frozen in `migration/routes.before.txt`. See §4 for the disposable-worktree comparison. | **52** (22 public, 20 in-page auth, 8 in-page admin, 1 redirect, 1 catch-all) |
| Routes, naive | `grep -c "<Route" src/App.tsx` | 56, which is wrong: it counts `<Routes>`, `<RouteFallback>` and `<RouterProvider>` |
| Parameterised routes | `migration/routes.json` | 20 |
| Strict-mode errors | `npx tsc -p tsconfig.app.json --noEmit --strict` | **39** before, **0** now |
| Design tokens | `grep -c "^\s*--" src/index.css` | **76** custom properties, plus a `theme.extend` block |
| Browser globals | `node migration/ssr-scan.mjs` | 146 occurrences in 54 files |
| …of those, on a server path | same | **13** before, **1** now, and that one is the client entry point |
| `import.meta.env` sites | `grep -rn "import.meta.env" src` | 5, all with hard-coded fallbacks |
| Edge functions (untouched) | `ls supabase/functions \| wc -l` | 38 |
| Build | `npm run build` | green, 5.9s |
| Repo gates | `npm run check` | green: migrations, lint ratchet, deno types |
| Security suite | `npm test` | 131 passed, 1 failed on an LLM provider rate limit, not code. Now 138 green after the outage work |

## 2. Where the earlier risk assessment was wrong

Lovable's assessment of this migration, checked against the repo:

| Their claim | Measured |
|---|---|
| "a large error wave" from strict TypeScript | **39 errors**, fixed in one sitting. Not a wave. |
| `tsconfig` has `noImplicitAny: false` | True, and also `strict: false` and `strictNullChecks: false`. Further from strict than described. |
| browser globals "must be guarded" | 146 occurrences, but only 13 on a server path, and the two most dangerous files already had `typeof window === "undefined"`. |
| "your 34 functions" | 38. |
| Tailwind tokens "ported by hand, a missed token is a silent regression" | Correct, and the largest remaining risk. 76 properties. |
| "the migration lands as a single chat turn and can be reverted from chat history" | True but thin. The tag `pre-tanstack-baseline` is the actual revert path and does not depend on a chat session. |

**My own first number was also wrong**, and worth saying: I reported 36 strict errors.
`tsc --strict` on the command line is overridden by an explicit `"noImplicitAny": false`
in the config file, so that run never had `noImplicitAny` on. The real figure was 39.

## 3. What was changed

Four commits, each reversible on its own.

- `a49e4c9` — the evidence baseline. No behaviour change.
- `12658da` — strict TypeScript on permanently, 39 errors fixed. Types aligned with the
  database where that was free (`Team`, `TeamMember`, `AIInsights`), guards captured
  where the compiler could not see through them, one documented cast where the honest fix
  was a product decision.
- `a691ea8` — 13 SSR crash sites down to 1. Nine were the same line:
  `window.location.origin` in a render body, now `src/config/site.ts`.
- `faa0db5` — the outage write-up and the SEO inventory.

## 4. The baseline, and the exact commands to compare against it

Everything lives in `migration/`.

| Artifact | What it is |
|---|---|
| `routes.before.txt` | the 52 pre-migration paths, frozen. The diff target. |
| `routes.txt` / `routes.json` | historical 52-path catalog used by the committed capture inventory |
| `baseline-v2/` | **the migration diffs against this.** 106 screenshots taken after the outage fix and after author bylines were restored, so they show the site as it now is |
| `baseline/` | the original 106, taken while the public surface was down. Kept for the record |
| `after-prep/` | the same 106 again; with `baseline` it is the pair that proves the preparation changed nothing |
| `seo-inventory.json` / `.md` | historical metadata pair from 53 route patterns. A fresh inventory records 64 browser cases, including separate success and miss cases and additional anonymous guard samples |
| `ssr-scan.json` | all 146 browser-global occurrences, classified by when they run |
| `baseline-checks.md` | build, tsc, lint and test output before anything changed |
| `URGENT-public-pages-are-404.md` | the outage |
| `routing-auth-contract.md` | manual walkthrough, including signed-in behavior and the full sign-in round trip |
| `visual-regression-checklist.md` | the five v4 mechanics most likely to drop a token |
| `migration-risks.md` | what was deliberately not fixed |

Compare the current route tree in a disposable worktree. The extractor overwrites
`routes.txt` and `routes.json`. Both capture modes use the historical catalog in the
main checkout. The current tree adds the reset-password, RSS, sitemap and go-by-ID routes,
plus the prompt kit, prompt, skill and workflow index routes.

```bash
route_tree=$(mktemp -d)
git worktree add --detach "$route_tree" HEAD
(cd "$route_tree" && node migration/extract-routes.mjs && diff migration/routes.before.txt migration/routes.txt)
git -C "$route_tree" restore -- migration/routes.json migration/routes.txt
git worktree remove "$route_tree"
```

Run both captures in a fresh, dedicated checkout of the revision under review
with dependencies installed via `bun install --frozen-lockfile`. Use that checkout
exclusively for this procedure so startup and teardown operate only on its own
[isolated test copy](../harness/test-copy/README.md). Apply the copy's exports in
the build shell so inherited Vite settings cannot select a different data source.

```bash
(
  copy_exports=$(harness/test-copy.sh up) &&
  eval "$copy_exports" &&
  npm run build
)
```

Continue only after the build succeeds. Each command below starts a fresh built
Worker and requires loopback port 4173 to be free. Both commands clear any inherited
`SHOT_BASE_URL`. Keep the copy up during capture and run `harness/test-copy.sh down`
afterward, including after a failed build or capture.

Capture the screenshots in a fresh output directory and compare them with the
historical set after Playwright succeeds.

```bash
shot_dir=$(mktemp -d) &&
env -u SHOT_BASE_URL SHOT_DIR="$shot_dir" npx playwright test --config=playwright.baseline.config.ts screenshots &&
node migration/compare-shots.mjs baseline-v2 "$shot_dir"
```

Expect 22 additional filenames and zero removals. Each viewport adds three public
detail fixtures, seven fixture-based edit or version URLs and the mixed-case
Menerio handoff. The original guard URLs keep their historical filenames.
The comparator exits 1 for the additions even if every shared image matches.
Review the shared-image differences separately.

Use the complete single-worker invocation to refresh both metadata inventory files
after all cases pass. Publication requires one worker to capture every SEO case
with no failures. A filter or shard can publish if its worker still captures
every case. A worker that captures a proper subset or records a failure leaves
both files in place.

```bash
env -u SHOT_BASE_URL npx playwright test --config=playwright.baseline.config.ts seo-inventory --workers=1 &&
git diff -- migration/seo-inventory.json migration/seo-inventory.md
```

The baselines assert anonymous guard outcomes, including exact sign-in return
values where the app provides them. For Menerio they assert the return pathname
because the return query grows nested redirect parameters on main. The blog
admin routes verify arrival at sign-in because main rewrites their return to
`/auth`. Use
[routing-auth-contract.md](routing-auth-contract.md) for the signed-in checks and
the full sign-in round trip.

The `/__tokens` capture preserves the historical comparison key for the retired
gallery and expects HTTP 404. To retire that capture, remove its case and its
assertions, then regenerate the committed inventory with
`node migration/build-screenshot-urls.mjs` in the same change.

**The historical noise floor was 3 of 106.** Two runs of identical code differ in
`admin@desktop`, `collections_id_edit@mobile` and `root@desktop`, because those pages
render live data. Baseline against after-prep differs in exactly one file,
`root@desktop`, one of those three. The preparation is under the noise.

`baseline-v2` against `baseline` differs in 12 files, and all twelve are pages the
outage had emptied: `root`, `discover`, `admin` and the three detail routes, each in
both viewports. The other 94 are byte-identical, which is a second and independent way
of saying the preparation moved nothing.

`baseline-v2` was then re-taken once more, after author bylines were restored to
logged-out visitors. The same 12 files moved again, each by a few kilobytes, which is
the avatar and the name. The same 94 stayed byte-identical through both database
changes.

## 5. Remaining risks

In `migration-risks.md`, with severity and what the migration must do about each. In
short: one HIGH that is not the migration's problem (the outage), one HIGH that the
migration must not try to fix mid-flight (the `Prompt` type), one HIGH that is the whole
point of the migration (SEO as a side effect), and three MEDIUM.

## 6. Blind spots

- 13 of 53 screenshot URLs use a synthetic parameter and photograph a not-found branch.
- The outage staleness is resolved: `baseline-v2` was taken after the fix and shows real
  content on all six affected routes. Diff against `baseline-v2`, not `baseline`.
- No authenticated screenshots at all. The routing contract covers that ground by hand.
- Edge functions untouched and untested beyond the existing HTTP suite.
- The one `npm test` failure is an LLM rate limit and was not chased.

## 7. The prompt for whoever runs the migration

> Migrate this Vite + React 18 SPA to TanStack Start with Tailwind v4 and strict
> TypeScript. Strict is already on and the codebase is at zero errors; keep it there.
>
> Hard constraints:
>
> - **Every URL path stays character-identical.** The list is
>   `migration/routes.before.txt`, 52 paths. Dump the new route tree the same way and diff it. `/__tokens` is
>   scaffolding and should be deleted, not migrated.
> - **Auth behaviour stays identical**, and it is not what you would guess: there are no
>   route guards, every guarded page renders sign-in *in place at its own URL*. Do not
>   convert those into redirects. All ten behaviours are in
>   `migration/routing-auth-contract.md`.
> - **Do not touch** `supabase/functions/**`, `supabase/migrations/**`, the database
>   schema, the MCP server, or the Cloudflare worker.
> - **Port all 76 design tokens, do not re-derive them.** They are HSL triples consumed
>   as `hsl(var(--token))`, and custom CSS uses `hsl(var(--token) / 0.08)`. Turning them
>   into complete colours in `@theme` breaks every slash-opacity use silently. The five
>   mechanics to get right are in `migration/visual-regression-checklist.md`.
> - **Move page metadata into route metadata** using `migration/seo-inventory.md`. This
>   is the reason for the migration: today `SEOHead` writes the head from a `useEffect`
>   and renders `null`.
> - **Mount the Tiptap editor client-only.** It initialises against the DOM.
>
> When you are done, say which of the four checks in `migration/READINESS.md` §4 you ran
> and what they returned.

## 8. Verdict

**READY WITH MINOR RISKS** — for the migration. Strict TypeScript is on at zero errors,
13 SSR crash sites are down to one client entry point, and there is a diffable baseline
of 52 routes, 106 screenshots and 53 head captures. The remaining migration risk is
concentrated in one place, the 76 Tailwind tokens, and the token gallery makes every one
of them visible in a single screenshot pair.

The blocker that stood here is gone. The public pages serve their content again, author
bylines are back for logged-out visitors, and both database changes are recorded on
`main`: `20260824013000_restore_anon_read_on_profiles.sql` and
`20260824021500_public_authors_are_visible_again.sql`. The security suite is 132 green.

The prompt kit gap is closed too, and the suite now has six tests that ask as a
logged-out visitor, which nothing in it did before. 138 green.

Start the migration with the prompt in section 7.
