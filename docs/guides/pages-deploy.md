# Publishing the app to GitHub Pages

app.nabiad.com is served by GitHub Pages. Since S2, a workflow (`.github/workflows/pages.yml`) can publish **only the files the app serves**, built by `scripts/build-pages.sh`:

`index.html`, `sw.js`, `config.js`, `manifest.json`, `CNAME`, `.nojekyll`, `favicon.ico`, `apple-touch-icon.png`, `history.enc`, `src/`, `assets/`, `vendor/`.

Everything else (`database/`, `docs/`, `tests/`, `tools/`, `scripts/`, `.rar-ai/`, agent files) stays in the repository but is no longer served from app.nabiad.com. The Tally Bridge updater reads `raw.githubusercontent.com`, not Pages, so it is not affected.

The build script fails if a file that `index.html`, the service worker's offline list, an on-demand `vendor/` script or the manifest names is missing, or if an excluded folder ends up in the site. The check runs on every pull request.

## Switching over (owner only, one time)

Until these steps are done, the workflow only builds and checks; Pages keeps serving `main` from the branch as before.

1. Settings → Pages → Build and deployment → Source: **GitHub Actions**. The custom domain app.nabiad.com and HTTPS stay as they are.
2. Settings → Secrets and variables → Actions → Variables → New repository variable: name `PAGES_DEPLOY`, value `actions`.
3. Actions → **Pages** → Run workflow (branch `main`). Wait for the green deploy.
4. Open app.nabiad.com, sign in, open a few pages. `app.nabiad.com/README.md` should now answer 404.

From then on every push to `main` deploys through the workflow, as merging did before.

## Rolling back

Settings → Pages → Source: **Deploy from a branch**, branch `main`, folder `/ (root)`. Then delete the `PAGES_DEPLOY` variable (or set it to anything else) so the workflow stops deploying. The app is served from the branch again on the next Pages build.
