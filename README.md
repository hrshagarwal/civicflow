# CivicFlow

Account roles and private demo account setup: [docs/ACCESS.md](docs/ACCESS.md).

**Live app:** https://civicflow-puce-nine.vercel.app

Clear the right garbage heap first. CivicFlow ranks reported heaps and plans which ones a single vehicle should clear
in a shift, for Kanpur and Saharanpur.

**Status:** first working version. Reports are shared through a Postgres database when one is set up
([docs/API.md](docs/API.md)), and otherwise stay on the device. The heaps shown at first are labelled sample data. New to the project? Start with [docs/CONTEXT.md](docs/CONTEXT.md).

## How it works

1. **Rank.** Each heap gets up to 100 points: size (30), standing water (30), days uncleared (20), a mapped drain within
   100 m (10), a school or hospital within 150 m (10). The weights are our own judgement and can be changed.
2. **Plan.** The planner checks every combination of the top 12 heaps on the real street network and returns the
   highest-scoring trip that fits the distance limit and the vehicle's capacity.
3. **Explain.** Each skipped heap comes with a reason, and what including it would cost.

## Run it

Needs Node.js 22.6 or newer.

```bash
npm ci
npm run dev   # http://localhost:3000
npm test
```

The tests compare the planner with a brute-force search on both cities' street graphs.

## Known limits

- Heap volumes per size are rough assumptions.
- We tested satellite elevation as a waterlogging signal. It did no better than chance on four reported localities,
  so it is not used (`routing/city_graph.py --check`).
- This is a clearing-priority tool. It does not predict floods.

## Credits

- Streets, waterways and landmarks: © OpenStreetMap contributors (ODbL)
- Heap detector (`public/models/heap.onnx`): YOLOv8n (Ultralytics), trained by our team in November 2026 on the public
  Roboflow garbage_detection v18 dataset (CC BY 4.0)
- Next.js, React, Leaflet, ONNX Runtime Web, OSMnx, NetworkX
