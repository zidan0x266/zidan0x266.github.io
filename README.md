# zidan0x266.github.io

Personal academic site of Zidan Zhang, served by GitHub Pages at <https://zidan0x266.github.io>.
Plain HTML, CSS and JavaScript: no build step, no Jekyll.

| Path | Contents |
|:--|:--|
| `index.html` | All page text: About, Research, Code, Contact |
| `data/publications.js` | Publication list and citation numbers, **generated from Google Scholar** (do not edit by hand) |
| `assets/css/style.css` | Styles (colors are variables at the top; dark mode included) |
| `assets/js/main.js` | Tabs, publication search/filter, figure zoom, theme toggle |
| `assets/img/` | Photo and research figures |
| `assets/Zidan_Zhang_CV.pdf` | Public CV (no phone number or referee contacts) |
| `tools/update_from_scholar.py` | Rebuilds `data/publications.js` from Google Scholar, with DOIs and full author lists from Crossref |
| `tools/scholar_overrides.json` | Hand corrections: co-first/corresponding marks, forced DOIs, excluded papers or co-authors |
| `tools/build_cv_from_scholar.py` | Writes the CV and résumé publication lists in `../Awesome` from the Scholar data and builds the PDFs (the résumé stays local) |
| `tools/crossref-cache.json` | Cache of Crossref lookups, so re-runs are fast and stable |
| `tools/contact-form-notify.gs` | Google Apps Script for the contact Google Form: emails each response in full, with Reply-To set to the sender |

## Updating

- **New papers and citation numbers:** run `python3 tools/update_from_scholar.py` and commit
  `data/publications.js` (and `tools/crossref-cache.json`). The script prints what it left out and why.
- **Corrections** (a co-first or corresponding mark, a wrong DOI, a paper or co-author to exclude):
  edit `tools/scholar_overrides.json` and run the script again.
- **Accepted papers Scholar doesn't list yet:** add them under `accepted` in `tools/scholar_overrides.json`
  (add `doi` once it exists to link the title). When Scholar lists the paper, the updater uses Scholar's entry
  and tells you to delete the hand-added one.
- **Latest publications** (About tab): shows the two newest first-author papers automatically. Their short
  introductions live under `summary` in `tools/scholar_overrides.json`; the updater warns when one is missing.
- **CV and résumé PDFs:** after updating from Scholar, run `python3 tools/build_cv_from_scholar.py`. It rewrites
  `Awesome/cv/publications.tex` and `Awesome/resume/publications.tex`, then builds `Awesome/cv.pdf`, `Awesome/resume.pdf`
  and the public CV in `assets/`. The résumé is built only locally and is not published. Edit its text in `Awesome/resume/*.tex`.
- **Text or figures:** edit `index.html`; put new images in `assets/img/research/`.
- **Contact form:** the Contact tab posts to a Google Form (URL and `entry.*` ids on `#contact-form` in `index.html`).
  If you change the form's questions or the "Reason for Contact" choices, update those ids/options to match.

Preview locally with `python3 -m http.server` and open <http://localhost:8000>.
