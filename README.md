# zidan0x266.github.io

Personal academic site of Zidan Zhang, served by GitHub Pages at <https://zidan0x266.github.io>.
Plain HTML, CSS and JavaScript: no build step, no Jekyll.

| Path | Contents |
|:--|:--|
| `index.html` | All page text: About, Research, Code, Contact |
| `data/publications.js` | Publication list, **generated from the CV** (do not edit by hand) |
| `assets/css/style.css` | Styles (colors are variables at the top; dark mode included) |
| `assets/js/main.js` | Tabs, publication search/filter, figure zoom, theme toggle |
| `assets/img/` | Photo and research figures |
| `assets/Zidan_Zhang_CV.pdf` | Public CV (no phone number or referee contacts) |
| `tools/build_publications.py` | Rebuilds `data/publications.js` from `../Awesome/cv/publications.tex` |
| `tools/contact-form-notify.gs` | Google Apps Script for the contact Google Form: emails each response in full, with Reply-To set to the sender |

## Updating

- **New paper:** add it to `Awesome/cv/publications.tex`, then run
  `python3 tools/build_publications.py` and commit `data/publications.js`.
- **Citation numbers** (About tab): edit the four `.stat` boxes in `index.html`.
- **CV PDF:** replace `assets/Zidan_Zhang_CV.pdf`.
- **Text or figures:** edit `index.html`; put new images in `assets/img/research/`.
- **Contact form:** the Contact tab posts to a Google Form (URL and `entry.*` ids on `#contact-form` in `index.html`).
  If you change the form's questions or the "Reason for Contact" choices, update those ids/options to match.

Preview locally with `python3 -m http.server` and open <http://localhost:8000>.
