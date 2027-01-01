# teachers.fyi

What school districts pay teachers, by role, degree and years taught, on a map.

```
npm install
npm run dev        # http://localhost:3000
npm test
npm run build
```

## How it fits together

- `app/`, `components/`: the Explore page and the district page (`components/District.tsx`, opened with `?loc=TX&open=<district id>`). Next.js, exported as static files. The maps are SVG drawn with d3.
- `lib/pay.ts`: filters to figures. `lib/ask.ts`: a sentence to filters, by matching words. `lib/url.ts`: filters to a shareable link. `lib/schedule.ts`: reads a printed schedule for the pay calculator.
- `public/data/`: what the page loads. `states.json` (state averages), `d/TX.json` (one file per state), `r/TX-principal.json` (subjects, grades and other staff, where a state splits them), `s/TX.json` (schools, with average teacher pay where federal data has it), `f/TX.json` (full printed schedules, for the district page), `index.json` (place search).
- `public/geo/`: county shapes per state, from `node scripts/build_geo.mjs`.
- `pipeline/`: finds, loads and checks new pay files every week. See [its README](pipeline/README.md).
- `scripts/build_data.py`: rebuilds `public/data/` from the collected pay files. Point `PAY_DATA` at them. They stay out of this repository, because some list individual staff. `scripts/reported.json` says who reports each statewide average we don't work out ourselves.

## Sentence search

A language model turns a question into filters (`lib/reading.ts`), our own lists find the place, and the page shows every filter so it can be corrected. The model never sees or writes pay. If it is slow, down or not set up, `lib/ask.ts` matches words instead.

| Setting | What it does |
| --- | --- |
| `AI_ON` | `1` turns the model on for a site hosted on Vercel, which signs in to [AI Gateway](https://vercel.com/docs/ai-gateway) by itself. Otherwise search uses word matching. |
| `AI_GATEWAY_API_KEY` | A gateway key, on the server only, for running anywhere else. |
| `AI_MODEL` | One of the models in `lib/gateway.ts`. The default is `deepseek/deepseek-v4.1-flash-1214`. |
| `AI_KEEP_NOTHING` | On by default: only providers that keep no questions are used. The gateway needs bought credits or a Pro plan for this. `0` turns it off, for testing with free credits. |

`npm run score` runs the 200 questions in `tests/questions.json` through word matching and, with a key set, through every model. To pass, a model gets 190 right and answers 95% within a second.

`sh scripts/try-search.sh` builds the site and sends a few questions to the real search route. `SET=fresh npm run score` asks the 60 questions in `tests/questions-fresh.json`, which were written before the prompt was tuned.

Before launch, set a gateway budget for the project and add a firewall rule in Vercel that limits `/api/read` for each IP address. The limit in the code only counts visits to one server.

`STATIC=1 npm run build` builds plain files in `out/` with no server and no model.

## Rules for the figures

- **Posted** (what a schedule says) and **paid** (what staff were paid) are never ranked together.
- Missing stays blank. **≈** marks a figure that rests on a guess, such as years read off step order.
- Every district shows its source and school year.
- No names or staff IDs, ever. Small groups are shown.

## Sources

State education agencies, district salary schedules, and NCES for locations. County and state shapes come from [us-atlas](https://github.com/topojson/us-atlas). Statewide schedule collections compiled by teacher unions in Connecticut and Missouri are left out until their reuse terms are settled. Inter and Inter Tight are under the [Open Font License](app/fonts/OFL.txt).

## License

The code is open source under the [MIT License](LICENSE). That covers the code only. The pay figures in `public/data/` come from the sources above, which may set their own terms for reuse.
