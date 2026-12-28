# Team context

Read this first if you are joining the project. Last updated: 29 Dec 2026.

Live app: https://civicflow-puce-nine.vercel.app (every push to `main` goes live in a few minutes).

## What CivicFlow does

Sanitation crews have more garbage heaps than one vehicle can clear in a shift. CivicFlow ranks the heaps and picks the
best set for that shift, then shows why the others were left out. It covers one area each in Kanpur (Govind Nagar) and
Saharanpur (old city and station).

One line: **other tools find garbage; CivicFlow decides which heaps one vehicle should clear today, and shows why.**

## The flow

1. A crew member reports a heap from a photo, or runs patrol mode with a phone on the vehicle.
2. Detection runs on the phone. A person always confirms the heap before it is saved.
3. Each heap gets a score out of 100: size, standing water, days uncleared, nearby drain, nearby school or hospital.
4. The planner picks the best set within the distance limit and vehicle capacity.
5. The crew clears a heap and can take an "after" photo.

## Where things are

| Path | What it is |
|---|---|
| `src/lib/planner.ts` | Scoring, route planner, merging of repeat reports |
| `src/lib/heapDetector.ts` | Runs the detection model in the browser |
| `src/components/` | Screens |
| `src/lib/strings.ts` | All Hindi and English text |
| `routing/city_graph.py` | Builds the street data in `public/geo/` from OpenStreetMap |
| `src/app/api/`, `src/lib/heap-api.ts` | Shared reports server ([setup](API.md)) |
| `tests/` | Planner tests, including a brute-force comparison, and server tests |

## Decisions so far

- **People confirm every heap.** The detector sometimes marks things that are not garbage.
- **Crews report standing water.** We tested satellite elevation instead; it did no better than chance on four
  localities with reported waterlogging, so we dropped it.
- **The planner is exact for the top 12 heaps.** "Best" means best under our scoring, not best for the city.
- **The weights are our own judgement**, so the app lets an officer change them.
- **The heaps in the app are sample data** and are labelled that way.

## Please don't claim

- that it predicts or prevents floods. Garbage is one reported cause of blocked drains, alongside silt, encroachment and
  construction
- that it is the first or only tool of its kind
- that any city uses it
- any number without a source link

## Figures for the abstract

Open each source and check the number before using it.

- Kanpur generates about 1,400 tonnes of waste a day, and door-to-door collection has stalled in about 50 of its 110
  wards: [Amar Ujala, 25 Dec 2026](https://www.amarujala.com/uttar-pradesh/kanpur/kanpur-waste-collection-stalled-in-50-wards-city-misses-out-on-a-spot-in-the-top-10-for-cleanliness-rankings-2026-12-25)
- Kanpur spent ₹7 crore on drain cleaning, yet many areas flooded in the first rain:
  [Amar Ujala, 20 Jun 2025](https://www.amarujala.com/uttar-pradesh/kanpur/kanpur-seven-crore-cleaned-drains-are-dirty-waterlogging-in-many-localities-in-the-first-rain-itself-2025-06-20)
- In Saharanpur, 42 mm of rain in about 2.5 hours left main roads knee-deep in water:
  [Amar Ujala, 13 Jun 2026](https://www.amarujala.com/uttar-pradesh/saharanpur/two-and-a-half-hours-of-rain-expose-the-reality-of-drain-cleaning-city-left-waterlogged-saharanpur-news-c-30-1-smrt1053-177395-2026-06-13)

## What is left for Round 1

- [x] App screens, in the navy, cream and marigold style the deck and video will share
- [x] Shared reports, so a supervisor sees reports from every phone
- [ ] Try the camera, GPS and patrol mode on a real phone
- [ ] 2–3 page abstract, saved as `docs/abstract.pdf`
- [x] Live link
- [ ] Slides and a demo video under 3 minutes
- [ ] Submit on Unstop by 3 PM on 31 Dec (the form closes at 6:28 PM)

## Working on the repo

```bash
git clone https://github.com/hrshagarwal/civicflow.git
cd civicflow
npm ci
npm run dev     # http://localhost:3000
npm test
```

Run `git pull` before you start and again just before you push. If a push is refused, pull and push again. **Never use
`git push --force`**: it removes other people's work and takes it off the live site.

The landing page goes in its own folder, `src/app/about/`, so it never clashes with the app at `/`. Reuse the colours and
fonts from `src/app/globals.css` (`bg-deep`, `text-sun`, `font-display`).

Commit from your own GitHub account. Keep commit messages short and about what
changed.
