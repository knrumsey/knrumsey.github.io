# Kellin Rumsey's website

This is a static site for GitHub Pages. The main pages are `index.html`, `publications.html`, `software.html`, and `leaderboard.html`; their shared styling is in `css/site.css`. The CV and software images live in `img/`.

To preview locally, run `python3 -m http.server` in the repository and visit `http://localhost:8000/`. No build step or package installation is needed for the main site.

## Leaderboard data

The leaderboard reads `data/leaderboard.json`, a compact summary generated from `sim_study_testfuncs.csv`. To rebuild it after updating the source CSV, run `python3 scripts/build_leaderboard.py` from the repository root. An alternate CSV path can be passed as the first argument. The input must have the same duqling synthetic-results columns, one record per method and scenario, and finite CRPS and FVU scores. The builder rejects duplicate method/scenario records and non-synthetic rows.

The builder ranks methods within each function, training size, noise level, design, and replication, including recorded fallback scores. It uses average ranks for ties, counts all tied lowest scores as wins, and includes ties at the top-10 cutoff. The page aggregates those ranks over the selected settings; successful-run times are retained for median calculation, and failures are counted separately. Only methods with complete coverage across selected settings are shown. When training sizes are combined, mean ranks mix fields of 28 and 32 methods. The plotted Pareto front is based on mean rank and median successful runtime; it does not reproduce the paper's rescaled relative-CRPS analysis. Inspect scenario coverage and benchmark conditions before adding new results.

The older `software2.html` page and its original theme assets are retained for compatibility. The `R/` scripts and other legacy files have also been left in place pending review.
