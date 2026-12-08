# VMC Buses — Vadodara City Transit

Polished, zero-build static web app for **Vadodara Municipal Corporation (VMC) City Buses & PM e-Buses**. Works directly by opening `index.html` or deploying to GitHub Pages, Netlify, or any static host.

## Files
- `index.html` — Semantic page shell, journey planner, route workspace, interactive map, and NOVA AI drawer.
- `styles.css` — Token-driven daylight and night-commute design system with responsive layouts.
- `app.js` — Search & keyboard autocomplete, direct + 1-transfer route matching, fleet filtering, reverse-direction timeline, distance/time/fare calculator, GPS nearby stops, Leaflet + OSRM road routing, and NOVA AI assistant.
- `data.js` — Bundled `window.VMC_ROUTES` and `window.VMC_TRANSLATIONS` (English, Gujarati, Hindi) so the app works offline and via `file://`.
- `routes.json`, `stops.json`, `translations.json` — Complete JSON database backups (all 12 routes, 122 stops, and 126 stop translations preserved and enriched).

## Features
- **4 Search Modes**: `From → To` (with swap button & popular trip chips), `Bus Number`, `Search by Route / Stop`, and `Nearby Places`.
- **Direct & 1-Transfer Routing**: Finds direct buses first and computes 1-transfer interchange connections when no single bus covers both stops.
- **Fleet Filtering**: Filter between all routes, **PM eBus (AC Electric)**, and **City Non-AC** buses.
- **Interactive Timeline & Fare Calculator**: Click any two stops on the timeline or dropdowns to compute distance, estimated travel time, and fare (`₹5` for first 3 km + `₹2` per additional 1.5 km), with forward/reverse route toggling.
- **Interactive Route Map**: Leaflet + OpenStreetMap with OSRM road-following geometry, clickable stop popups showing connecting buses, clean/all label toggle, and GPS nearby-stop detection.
- **Multilingual & Dual Theme**: Full English, Gujarati (`ગુજરાતી`), and Hindi (`हिन्दी`) UI & stop names, plus Light & Dark themes.
