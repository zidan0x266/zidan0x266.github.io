#!/usr/bin/env python3
"""Rebuild data/publications.js from the public Google Scholar profile.

    python3 tools/update_from_scholar.py

What it does
  1. Reads every article and the citation totals from the Scholar profile.
  2. Looks each article up on Crossref (by title) for the DOI and the full,
     untruncated author list. Results are cached in tools/crossref-cache.json.
  3. Applies tools/scholar_overrides.json: authorship marks, forced DOIs,
     display titles, excluded titles and excluded co-authors, and adds
     accepted papers that Scholar does not list yet.
  4. Drops preprints that have a published version, and writes
     data/publications.js (papers + Scholar metrics) for the site.

Only the standard library is used. Scholar sometimes refuses scripted
requests; if that happens, wait a while and run it again.
"""
import difflib
import html
import json
import re
import sys
import time
import unicodedata
import urllib.parse
import urllib.error
import urllib.request
from datetime import date
from pathlib import Path

SCHOLAR_USER = "-5iNFrMAAAAJ"
ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "data" / "publications.js"
OVERRIDES = ROOT / "tools" / "scholar_overrides.json"
CACHE = ROOT / "tools" / "crossref-cache.json"

BROWSER_UA = ("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 "
              "(KHTML, like Gecko) Chrome/131.0 Safari/537.36")
CROSSREF_UA = "site-publication-updater/1.0 (static academic homepage)"


# ----------------------------------------------------------------- helpers
def get(url, ua, accept="text/html", tries=6):
    req = urllib.request.Request(url, headers={"User-Agent": ua, "Accept": accept,
                                               "Accept-Language": "en-US,en;q=0.9"})
    for n in range(tries):
        try:
            with urllib.request.urlopen(req, timeout=30) as r:
                return r.read().decode("utf-8", "replace")
        except urllib.error.HTTPError as e:
            if e.code not in (429, 500, 502, 503, 504) or n == tries - 1:
                raise
            wait = int(e.headers.get("Retry-After") or 0) or 2 ** (n + 1)
            time.sleep(min(wait, 60))


def text(fragment):
    return html.unescape(re.sub(r"<[^>]+>", "", fragment or "")).strip()


def norm(s):
    s = unicodedata.normalize("NFKD", text(s)).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]+", " ", s).strip()


def similar(a, b):
    return difflib.SequenceMatcher(None, norm(a), norm(b)).ratio()


def esc(s):
    return html.escape(s, quote=False)


# ----------------------------------------------------------------- Scholar
def fetch_scholar():
    base = f"https://scholar.google.com/citations?user={SCHOLAR_USER}&hl=en"
    page0 = get(base, BROWSER_UA)
    stats = [int(x) for x in re.findall(r'class="gsc_rsb_std">(\d+)<', page0)]
    since = re.search(r'class="gsc_rsb_sth">\s*Since (\d{4})', page0)
    if len(stats) < 6:
        sys.exit("Could not read the citation table from Scholar (blocked or layout changed). Try again later.")
    metrics = {"citations": stats[0], "citationsSince": stats[1], "hIndex": stats[2],
               "hIndexSince": stats[3], "i10": stats[4], "i10Since": stats[5],
               "sinceYear": int(since.group(1)) if since else None, "fetched": date.today().isoformat()}

    rows, start = [], 0
    while True:
        page = get(f"{base}&view_op=list_works&sortby=pubdate&cstart={start}&pagesize=100", BROWSER_UA)
        found = re.findall(r'<tr class="gsc_a_tr">(.*?)</tr>', page, re.S)
        for r in found:
            t = re.search(r'<a href="([^"]*)" class="gsc_a_at">(.*?)</a>', r, re.S)
            grays = re.findall(r'<div class="gs_gray">(.*?)</div>', r, re.S)
            c = re.search(r'<a href="([^"]*)" class="gsc_a_ac[^"]*">([^<]*)</a>', r)
            y = re.search(r'class="gsc_a_h gsc_a_hc gs_ibl">([^<]*)<', r)
            venue = re.sub(r'<span class="gs_oph">.*?</span>', "", grays[1]) if len(grays) > 1 else ""
            rows.append({
                "title": text(t.group(2)),
                "scholarUrl": "https://scholar.google.com" + html.unescape(t.group(1)),
                "authors": text(grays[0]) if grays else "",
                "venue": text(venue),
                "year": int(text(y.group(1))) if y and text(y.group(1)).isdigit() else 0,
                "citedBy": int(text(c.group(2))) if c and text(c.group(2)).isdigit() else 0,
                "citedByUrl": html.unescape(c.group(1)) if c and c.group(1) else "",
            })
        if len(found) < 100:
            break
        start += 100
        time.sleep(2)
    if not rows:
        sys.exit("Scholar returned no articles (blocked or layout changed). Try again later.")
    return metrics, rows


# ----------------------------------------------------------------- Crossref
SELECT = "DOI,title,author,container-title,volume,issue,page,article-number,issued,type"


def crossref_lookup(row, forced_doi, cache):
    key = forced_doi or ("title:" + norm(row["title"]))
    if key in cache:
        return cache[key]
    item = None
    try:
        if forced_doi:
            data = json.loads(get("https://api.crossref.org/works/" + urllib.parse.quote(forced_doi),
                                  CROSSREF_UA, "application/json"))
            item = data["message"]
        else:
            q = urllib.parse.urlencode({"query.bibliographic": row["title"], "query.author": "Zhang",
                                        "rows": 5, "select": SELECT})
            data = json.loads(get("https://api.crossref.org/works?" + q, CROSSREF_UA, "application/json"))
            best, best_score = None, 0.0
            for it in data["message"]["items"]:
                score = similar((it.get("title") or [""])[0], row["title"])
                if it.get("type") == "posted-content" and "rxiv" not in row["venue"].lower() and row["venue"]:
                    score -= 0.05          # prefer the journal version of a published paper
                if score > best_score:
                    best, best_score = it, score
            item = best if best_score >= 0.88 else None
    except urllib.error.HTTPError as e:
        if not (forced_doi and e.code == 404):
            sys.exit(f"Crossref lookup failed ({e}) for: {row['title'][:70]}. Nothing was written; run again later.")
        item = {"DOI": forced_doi}             # DOI exists, just not registered with Crossref
    except Exception as e:
        sys.exit(f"Crossref lookup failed ({e}) for: {row['title'][:70]}. Nothing was written; run again later.")
    finally:
        time.sleep(1.0)
    keep = None
    if item:
        keep = {k: item.get(k) for k in ("DOI", "title", "author", "container-title", "volume", "issue",
                                         "page", "article-number", "issued", "type")}
    cache[key] = keep
    return keep


# ----------------------------------------------------------------- names
def is_me(given, family):
    g = re.sub(r"[^a-z]", "", (given or "").lower())
    f = (family or "").lower().strip()
    if f == "zhang" and g in {"zidan", "zid", "zd", "z"}:
        return True
    return f in {"zidan", "zi-dan"} and g == "zhang"        # family/given swapped


def full_name(a):
    # Crossref sometimes sends names and journal titles already HTML-encoded ("&amp;"): decode once.
    return html.unescape(" ".join(x for x in (a.get("given"), a.get("family")) if x).strip() or a.get("name", ""))


def names_match(a, wanted):
    """Exact full-name match, in either name order, ignoring case and accents."""
    n = norm(full_name(a))
    w = norm(wanted)
    return n == w or n == " ".join(reversed(w.split()))


def clean_title(t):
    if not t or "mml:" in t:
        return None
    t = re.sub(r"</?(?!(?:sub|sup|i)\b)[a-z][^>]*>", "", t)          # keep only <sub>, <sup>, <i>
    return re.sub(r"\s+", " ", t).strip()


# ----------------------------------------------------------------- build
def build():
    ov = json.loads(OVERRIDES.read_text(encoding="utf-8"))
    roles = {k.lower(): v for k, v in ov.get("roles", {}).items() if not k.startswith("_")}
    forced = {k.lower(): v for k, v in ov.get("doi", {}).items() if not k.startswith("_")}
    fixes = {k.lower(): v for k, v in ov.get("fix", {}).items() if not k.startswith("_")}
    excl_titles = [e.lower() for e in ov.get("exclude", []) if not e.startswith("_help")]
    excl_authors = ov.get("exclude_authors", [])
    summaries = {k.lower(): v for k, v in ov.get("summary", {}).items() if not k.startswith("_")}
    cache = json.loads(CACHE.read_text(encoding="utf-8")) if CACHE.exists() else {}

    print("Reading Google Scholar…")
    metrics, rows = fetch_scholar()
    print(f"  {len(rows)} Scholar entries; {metrics['citations']} citations, h-index {metrics['hIndex']}")

    pubs, dropped = [], []
    for row in rows:
        tl = row["title"].lower()
        if any(e in tl for e in excl_titles):
            dropped.append(("excluded title", row["title"]))
            continue
        fdoi = next((d for k, d in forced.items() if k in tl), None)
        cr = crossref_lookup(row, fdoi, cache)
        authors = (cr or {}).get("author") or []

        hit = next((a for a in authors for w in excl_authors if names_match(a, w)), None)
        if hit:
            dropped.append((f"co-author {full_name(hit)}", row["title"]))
            continue

        if not authors and excl_authors:
            initials = [w.split()[0][0] + " " + w.split()[-1] for w in excl_authors]
            if any(re.search(r"\b" + re.escape(i) + r"\b", row["authors"]) for i in initials):
                print(f"  ? could not check full author list (Scholar shows {row['authors'][:60]}): {row['title'][:60]}")
        doi = (cr or {}).get("DOI", "")
        preprint = ("rxiv" in row["venue"].lower() or not row["venue"]
                    or (cr or {}).get("type") == "posted-content")
        if authors:
            parts, lead = [], False
            for i, a in enumerate(authors):
                me = is_me(a.get("given"), a.get("family"))
                lead = lead or (me and i == 0)
                parts.append(f"<b>{esc(full_name(a))}</b>" if me else esc(full_name(a)))
            author_html = ", ".join(parts)
        else:  # Scholar's own (possibly truncated) list
            author_html = esc(row["authors"])
            author_html = re.sub(r"\b(Z|ZD|Z D) Zhang\b", r"<b>\g<0></b>", author_html)
            lead = bool(re.match(r"(Z|ZD|Z D) Zhang\b", row["authors"]))

        fix = fixes.get(doi.lower(), {})
        if fix.get("authors"):
            author_html = ", ".join(f"<b>{esc(n)}</b>" if n == fix.get("me") else esc(n) for n in fix["authors"])
            lead = fix["authors"][0] == fix.get("me")
        title = fix.get("title") or clean_title(((cr or {}).get("title") or [None])[0]) or esc(row["title"])
        journal = ((cr or {}).get("container-title") or [None])[0]
        journal = html.unescape(journal) if journal else journal
        if journal and cr:
            vol, iss = cr.get("volume"), cr.get("issue")
            pages = (cr.get("page") or cr.get("article-number") or "").replace("-", "–")
            details = ", ".join(x for x in [(vol or "") + (f" ({iss})" if iss and vol else ""), pages] if x)
        else:
            journal = re.split(r"\s+\d|,", row["venue"])[0].strip() or ("Preprint" if preprint else "")
            details = row["venue"][len(journal):].lstrip(" ,")
        if preprint and (not journal or journal == "Preprint"):
            journal = ("ChemRxiv" if doi.startswith("10.26434/") else "arXiv" if "arxiv" in doi.lower()
                       else "bioRxiv" if doi.startswith("10.1101/") else "Preprint")
        journal = fix.get("journal", journal)
        details = fix.get("details", details)
        r_roles = roles.get(doi.lower(), [])
        pubs.append({
            "title": title,
            "authors": author_html,
            "journal": esc(journal),
            "year": row["year"] or (((cr or {}).get("issued") or {}).get("date-parts") or [[0]])[0][0],
            "details": esc(details),
            "url": f"https://doi.org/{doi}" if doi else row["scholarUrl"],
            "doi": doi,
            "citedBy": row["citedBy"],
            "citedByUrl": row["citedByUrl"],
            "preprint": preprint,
            "leadAuthor": lead,
            "coFirst": "coFirst" in r_roles,
            "corresponding": "corresponding" in r_roles,
            "summary": summaries.get(doi.lower(), ""),
        })

    # Accepted papers Scholar does not list as published yet. They go first (they are the newest),
    # and a preprint of one is dropped below like any preprint of a published paper.
    accepted = []
    for a in ov.get("accepted", {}).get("papers", []):
        same = [r for r in rows if similar(r["title"], a["title"]) > 0.85]
        if any(r["venue"] and "rxiv" not in r["venue"].lower() for r in same):
            print(f"  ! Scholar now lists this accepted paper as published; delete it under 'accepted' "
                  f"(and any preprint DOI forced for it under 'doi') in tools/scholar_overrides.json: {a['title'][:70]}")
            continue
        doi = a.get("doi", "")
        a_roles = a.get("roles") or roles.get(doi.lower(), [])
        cited = max(same, key=lambda r: r["citedBy"], default=None)   # Scholar's preprint entry, if any
        accepted.append({
            "title": a["title"],
            "authors": ", ".join(f"<b>{esc(n)}</b>" if n == a["me"] else esc(n) for n in a["authors"]),
            "journal": esc(a["journal"]),
            "year": a["year"],
            "details": esc(a.get("details", "")),
            "url": f"https://doi.org/{doi}" if doi else "",
            "doi": doi,
            "citedBy": cited["citedBy"] if cited else 0,
            "citedByUrl": cited["citedByUrl"] if cited else "",
            "preprint": False,
            "leadAuthor": a["authors"][0] == a["me"],
            "coFirst": "coFirst" in a_roles,
            "corresponding": "corresponding" in a_roles,
            "summary": summaries.get(doi.lower(), "") if doi else "",
        })
        print(f"  + accepted ({a['journal']}, {a['year']}): {a['title'][:80]}")
    pubs = accepted + pubs

    # Preprints that also appear as a published paper are duplicates.
    final = []
    for p in pubs:
        if p["preprint"] and any(not q["preprint"] and similar(q["title"], p["title"]) > 0.85 for q in pubs):
            dropped.append(("preprint of a published paper", text(p["title"])))
            continue
        p["first"] = p["leadAuthor"] or p["coFirst"] or p["corresponding"]
        final.append(p)

    CACHE.write_text(json.dumps(cache, ensure_ascii=False, indent=1, sort_keys=True), encoding="utf-8")
    OUT.write_text(
        f"// Generated by tools/update_from_scholar.py from Google Scholar on {date.today()}.\n"
        "// Do not edit by hand: change tools/scholar_overrides.json and re-run the script.\n"
        "window.SITE_SCHOLAR = " + json.dumps(metrics) + ";\n"
        "window.SITE_PUBLICATIONS = " + json.dumps(final, ensure_ascii=False, indent=1) + ";\n",
        encoding="utf-8")

    newest_first = sorted((p for p in final if not p["preprint"] and (p["leadAuthor"] or p["coFirst"])),
                          key=lambda p: -p["year"])[:2]   # sorted() is stable: Scholar's date order breaks ties
    for p in newest_first:
        if not p["summary"]:
            print(f"  ! shown on the About tab without an introduction; add one under 'summary' in "
                  f"tools/scholar_overrides.json for {p['doi'] or 'this paper'}: {text(p['title'])[:70]}")
    n_first = sum(p["first"] for p in final)
    no_doi = [text(p["title"]) for p in final if not p["doi"] and p["url"]]
    print(f"Wrote {len(final)} publications ({n_first} first/co-first/corresponding, "
          f"{sum(p['preprint'] for p in final)} preprint) to {OUT.relative_to(ROOT)}")
    for why, t in dropped:
        print(f"  - left out ({why}): {t[:90]}")
    for t in no_doi:
        print(f"  ? no DOI found, linked to Scholar instead: {t[:90]}")


if __name__ == "__main__":
    build()
