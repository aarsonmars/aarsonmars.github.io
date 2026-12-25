# Sagar Bhandari — Personal Website

![Website Screenshot](./img/website-screenshot-2026.png)

Source code for [sagarbhandari.name.np](https://sagarbhandari.name.np), the personal website of Sagar Bhandari, a transportation Engineer-in-Training (EIT) based in Halifax, Nova Scotia, with a MASc in Civil Engineering from Dalhousie University. The site showcases transportation engineering, GIS, data analytics, and machine learning projects.

Built with plain HTML, CSS, and JavaScript — no build step. Deployed on Netlify from this repository.

## Featured Projects

- **[Halifax Intersection Operations Explorer](https://aarsonmars.github.io/halifax-intersection-explorer/)** — Halifax junctions animated car by car from real HRM turning-movement counts, with movement tables, peak-hour volumes, and PHF. Lives in its own repository: [halifax-intersection-explorer](https://github.com/aarsonmars/halifax-intersection-explorer).
- **[Halifax Transit Explorer](https://sagarbhandari.name.np/halifax-transit-explorer/)** — Halifax Transit frequency, access, ridership, population density, and proposed BRT routes from GTFS, passenger counts, census, and HRM open data. Lives in its own repository: [halifax-transit-explorer](https://github.com/aarsonmars/halifax-transit-explorer).
- **[Halifax Collision Data Explorer](https://sagarbhandari.name.np/projects/apps/InteractivePlot/index.html)** — Interactive maps, heatmaps, and trend views for exploring Halifax collision patterns by season, time, and road-user safety.
- **[Overpass Explorer](https://sagarbhandari.name.np/projects/apps/overpass-explorer/index.html)** — Explore and map OpenStreetMap features using category presets or custom Overpass API queries, with export in common formats.
- **[AI Racing Simulator](https://sagarbhandari.name.np/projects/apps/AIRacingSimulator/index.html)** — Neural-network agents learn to drive around a track autonomously through repeated training.
- **[Nepali Name Generator](https://generatenames.streamlit.app/)** — AI-powered Streamlit app for generating Nepali names ([source](https://github.com/aarsonmars/Nepali-Name-Generator)).

More experiments (games and small simulations) are under `projects/games/` and `projects/apps/`.

## Structure

- `index.html` — Homepage: hero, featured projects, core skills
- `home.css`, `main.js`, `script.js` — Homepage styles and behaviour
- `projects/` — Projects page (`index.html`, `styles.css`, `script.js`)
  - `projects/apps/` — Interactive apps (collision explorer, Overpass Explorer, AI Racing Simulator, and smaller simulations)
  - `projects/games/` — Browser games (Wordle, Mathle, Piano Tiles, Prime Hangman, Flappy Bird, word puzzle)
- `about/` — Contact page and related assets
- `resume/` — Resume page
- `img/` — Images used across the website
- `sitemap.xml`, `robots.txt` — Search engine indexing
- `404.html` — Custom error page

## Technologies

- HTML5, CSS3, vanilla JavaScript
- Leaflet and Plotly.js for maps and data visualization
- Font Awesome icons
- Canvas API for animations, games, and simulations
