# QuantLens design pack (v2: charcoal + orange terminal)

Replace the contents of your repo's `design/` folder with this.

- `QuantLens_front_end.html`  open in a browser to see the Overview (dark).
- `screens/`  22 PNGs: 10 views x dark/light, plus Synthesis fallback in both themes.
- `source/static/`  one HTML file per view and theme (CSS variables at the top = the design tokens).
- `source/dc/`  the full interactive design source (all 10 views, theme toggle).

## Tokens (light / dark)
bg #F3F2EF / #121110, card #FFFFFF / #1B1A18, accent #EE6A3C / #F27A4C,
text #161616 / light, bull #14804F / #3DD598, bear #C0243C, amber #8A5A00.
Fonts: Manrope (headings), Inter (body), IBM Plex Mono (numbers).
Sidebar: charcoal gradient, active item orange pill. 12-column bento grid, collapses under 1100px.

## Placeholders (replace with real API data, never ship as is)
- News headlines and events are bracketed placeholders.
- Price line on Overview is illustrative; real chart needs a price-history field from the API.
- Methodology cells marked [from results] (S0m score, S3q comparison/CI, S4-B CI).
- All numbers shown are from the RELIANCE.NS run of 4 Dec 2026; bind them to the real report JSON.

## Claude Code prompt
"Read design/README.md and design/source/static/*.html. Rebuild the React client to match these screens
(sidebar + 10 views, dark/light toggle, same tokens). Keep every existing API call, calculation, Gemini
mode badge (explanation.mode / synthesis.mode), warning and provenance label. Do not replace real data
with the sample values. Build one view at a time, starting with Overview, and show me each."
