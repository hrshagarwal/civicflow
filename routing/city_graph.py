"""Build the street graph the CivicFlow planner uses, and test whether satellite elevation can predict waterlogging.

    pip install -r python-packages.txt
    python city_graph.py --area kanpur          # writes ../public/geo/kanpur_city.json (OpenStreetMap)
    python city_graph.py --check --dem <folder with N26_00_E080.tif>   # Copernicus GLO-30 elevation test

Result of --check (28 Dec 2026): four localities with reported waterlogging averaged the 49th percentile for
"lower than its surroundings", i.e. chance. So elevation is NOT used in the ranking; crews report standing water.
"""
import argparse, json, pathlib
import networkx as nx
import numpy as np
import osmnx as ox
import rasterio
import requests
from rasterio.windows import from_bounds
from scipy.ndimage import gaussian_filter, map_coordinates, uniform_filter
from shapely.geometry import LineString, Point
from shapely.ops import unary_union

OUT = pathlib.Path(__file__).resolve().parent.parent / 'public' / 'geo'
ox.settings.requests_timeout = 300
HIGHWAYS = '["highway"~"primary|secondary|tertiary|unclassified|residential|living_street|service"]'

AREAS = {
    'kanpur': dict(label='Govind Nagar', city='Kanpur', centre=(26.4520, 80.3068), tile='N26_00_E080'),
    'saharanpur': dict(label='Old city & station', city='Saharanpur', centre=(29.9660, 77.5480), tile='N29_00_E077'),
}


class Lowness:
    """Metres below (+) or above (-) the mean ground level of the surrounding ~1 km square."""

    def __init__(self, tif, bbox, neighbourhood_m=1000):
        w, s, e, n = bbox
        pad = 0.02
        with rasterio.open(tif) as src:
            win = from_bounds(w - pad, s - pad, e + pad, n + pad, src.transform).round_offsets().round_lengths()
            z = src.read(1, window=win).astype(float)
            self.inv = ~src.window_transform(win)
            res = src.res[0] * 111_320
        z = gaussian_filter(z, 1.5)  # calm single-building noise in the surface model
        self.grid = uniform_filter(z, int(neighbourhood_m / res) | 1) - z

    def at(self, lon, lat):
        c, r = self.inv * (np.asarray(lon, float), np.asarray(lat, float))
        return map_coordinates(self.grid, [np.asarray(r) - 0.5, np.asarray(c) - 0.5], order=1, mode='nearest')


def edge_line(G, u, v, d):
    return d.get('geometry') or LineString([(G.nodes[n]['x'], G.nodes[n]['y']) for n in (u, v)])


def name_of(d):
    n = d.get('name')
    return ' / '.join(n) if isinstance(n, list) else (n or '')


def build(key, radius=1200):
    a = AREAS[key]
    G = ox.graph_from_point(a['centre'], dist=radius, custom_filter=HIGHWAYS, simplify=True)
    G = nx.Graph(ox.convert.to_undirected(G))
    G = G.subgraph(max(nx.connected_components(G), key=len)).copy()
    edges = list(G.edges(data=True))
    try:
        W = ox.features_from_point(a['centre'], {'waterway': ['drain', 'ditch', 'stream', 'river', 'canal']}, dist=radius)
        W = W[W.geom_type.isin(['LineString', 'MultiLineString'])]
    except ox._errors.InsufficientResponseError:
        W = None
    water = []
    if W is not None and len(W):
        crs = W.estimate_utm_crs()
        wu = unary_union(list(W.to_crs(crs).geometry))
        from pyproj import Transformer
        tr = Transformer.from_crs(4326, crs, always_xy=True)
        for g in W.geometry:
            for part in getattr(g, 'geoms', [g]):
                water.append([[round(y, 6), round(x, 6)] for x, y in part.coords])

    ids = {n: i for i, n in enumerate(G.nodes)}
    out_edges = []
    for u, v, d in edges:
        line = edge_line(G, u, v, d)
        coords = [[round(y, 6), round(x, 6)] for x, y in line.coords]
        a0 = (G.nodes[u]['y'], G.nodes[u]['x'])
        if abs(coords[0][0] - a0[0]) + abs(coords[0][1] - a0[1]) > 1e-5:
            coords.reverse()  # geometry must run u -> v
        e = dict(u=ids[u], v=ids[v], m=round(float(d['length']), 1), name=name_of(d), pts=coords)
        if water:
            mid = line.interpolate(0.5, normalized=True)
            e['water'] = round(Point(*tr.transform(mid.x, mid.y)).distance(wu))
        out_edges.append(e)
    doc = dict(key=key, label=a['label'], city=a['city'], centre=a['centre'], radius_m=radius,
               km=round(sum(e['m'] for e in out_edges) / 1000, 1),
               nodes=[[round(G.nodes[n]['y'], 6), round(G.nodes[n]['x'], 6)] for n in G.nodes],
               edges=out_edges, waterways=water,
               landmarks=landmarks(a['centre'], radius))
    f = OUT / f'{key}_city.json'
    f.write_text(json.dumps(doc, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    print(f"{key}: {len(out_edges)} streets, {doc['km']} km, {len(water)} mapped waterways, {len(doc['landmarks'])} landmarks, "
          f"{f.stat().st_size // 1024} KB")


# Localities named in August 2026 waterlogging reports (Amar Ujala, 5-6 Aug 2026), with spelling variants.
REPORTED = {'Sarvodaya Nagar': 'sarvoday', 'Govind Nagar': 'govind ?nagar', 'Lal Bangla': 'lal ?bang', 'Chakeri': 'chakeri'}


def overpass(query):
    r = requests.post('https://overpass-api.de/api/interpreter', data={'data': query}, timeout=200,
                      headers={'User-Agent': 'civic-map-research/1.0'})
    r.raise_for_status()
    return [(e.get('lat') or e['center']['lat'], e.get('lon') or e['center']['lon'], e.get('tags', {}))
            for e in r.json()['elements']]


def check(dem, r_m=500, trials=2000):
    """Are reported localities lower than random spots on Kanpur's roads? Four places only, so just a sanity check.
    Each locality is placed at the median position of the OSM features named after it."""
    s, w, n, e = 26.38, 80.22, 26.54, 80.44
    box = f'({s},{w},{n},{e})'
    low = Lowness(dem / 'N26_00_E080.tif', (w, s, e, n))
    rng = np.random.default_rng(0)
    ang, rad = rng.uniform(0, 2 * np.pi, 200), r_m * np.sqrt(rng.uniform(0, 1, 200))

    def score(lat, lon):
        v = low.at(lon + rad * np.cos(ang) / (111320 * np.cos(np.radians(lat))), lat + rad * np.sin(ang) / 111320)
        return float(np.mean(v))

    roads = overpass(f'[out:json][timeout:180];way[highway=residential]{box};out center;')
    pick = rng.choice(len(roads), min(trials, len(roads)), replace=False)
    base = np.array([score(*roads[i][:2]) for i in pick])
    print(f'baseline: {len(base)} random residential streets of {len(roads)}')
    got = []
    for name, rx in REPORTED.items():
        hits = overpass(f'[out:json][timeout:120];(nwr[name~"{rx}",i]{box};nwr["addr:suburb"~"{rx}",i]{box};'
                        f'nwr["addr:street"~"{rx}",i]{box};);out center;')
        if not hits:
            print(f'  {name}: nothing in OSM carries this name, skipped')
            continue
        lat, lon = np.median([h[0] for h in hits]), np.median([h[1] for h in hits])
        v = score(lat, lon)
        got.append((base < v).mean() * 100)
        print(f'  {name}: {len(hits)} features, centre {lat:.4f},{lon:.4f}, {v:+.2f} m below surroundings, percentile {got[-1]:.0f}')
    if got:
        print(f'  average percentile {np.mean(got):.0f} over {len(got)} places (50 = no better than chance)')


def landmarks(centre, radius):
    """Named places people use for directions, since most lanes have no name in OSM."""
    lat, lon = centre
    q = ''.join(f'nwr[name][{k}](around:{radius},{lat},{lon});'
                for k in ('amenity', 'shop', 'railway~"^(station|halt)$"', 'leisure', 'tourism', 'office'))
    return [[round(a, 6), round(b, 6), t.get('name:en') or t['name'], t.get('amenity', '')] for a, b, t in overpass(f'[out:json][timeout:120];({q});out center;')]


if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('--area', choices=list(AREAS))
    ap.add_argument('--dem', type=pathlib.Path)
    ap.add_argument('--check', action='store_true')
    args = ap.parse_args()
    if args.check:
        check(args.dem)
    else:
        for k in [args.area] if args.area else AREAS:
            build(k)
