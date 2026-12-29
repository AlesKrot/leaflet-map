"""Collects hiking trails for public/data/hiking-routes.topojson.gz from an OpenStreetMap extract (ODbL).

  curl -LO https://download.geofabrik.de/europe/poland-latest.osm.pbf      (2 GB, keep it outside the repository)
  python3 -m venv env && env/bin/pip install osmium
  env/bin/python scripts/build-trails.py poland-latest.osm.pbf routes.geojson
  npx mapshaper routes.geojson -simplify dp interval=5 keep-shapes -rename-layers routes \
    -o format=topojson precision=0.00001 routes.json && gzip -9 -n -c routes.json > public/data/hiking-routes.topojson.gz
"""
import json
import sys
from collections import defaultdict

import osmium
from osmium import osm
from osmium.filter import IdFilter

source, output = sys.argv[1:3]
POLAND = 49715
# Trails abroad reach into the extract. One along the border has about half of its points in Poland.
MIN_SHARE_IN_POLAND = 0.2
KEPT_TAGS = ('ref', 'from', 'to', 'distance')

routes, border_ways = {}, []
for relation in osmium.FileProcessor(source, osm.RELATION):
    tags = relation.tags
    if relation.id == POLAND:
        border_ways = [member.ref for member in relation.members if member.type == 'w' and member.role in ('outer', '')]
    elif (tags.get('type') in ('route', 'superroute') and tags.get('route') in ('hiking', 'foot', 'walking')
          and tags.get('state') not in ('proposed', 'abandoned')):
        routes[relation.id] = {
            'tags': dict(tags),
            'ways': [member.ref for member in relation.members if member.type == 'w'],
            'children': [member.ref for member in relation.members if member.type == 'r'],
        }


def colour_of(tags):
    """The colour tag, or the colour of the painted sign: osmc:symbol = way colour:background:sign colour_shape."""
    if tags.get('colour'):
        return tags['colour']
    symbol = tags.get('osmc:symbol', '').split(':')
    sign = symbol[2].split('_')[0] if len(symbol) > 2 else ''
    return sign if sign in ('red', 'blue', 'green', 'yellow', 'black') else None


# Many trails (nearly all in the Tatras) are one relation made of sections: show the whole trail once, not its sections.
# National and international trails are collections of separate trails, which stay as they are.
absorbed = set()


def ways_of(route_id, seen):
    route = routes[route_id]
    ways = list(route['ways'])
    colour = colour_of(route['tags'])
    if colour and route['tags'].get('network') not in ('nwn', 'iwn'):
        for child in route['children']:
            if child in routes and child not in seen and colour_of(routes[child]['tags']) == colour:
                seen.add(child)
                absorbed.add(child)
                ways += ways_of(child, seen)
    return ways


members = {route_id: list(dict.fromkeys(ways_of(route_id, {route_id}))) for route_id in routes}
members = {route_id: ways for route_id, ways in members.items() if ways and route_id not in absorbed}

needed = {way for ways in members.values() for way in ways} | set(border_ways)
nodes_of = {way.id: [node.ref for node in way.nodes] for way in osmium.FileProcessor(source, osm.WAY).with_filter(IdFilter(needed))}
needed = {node for nodes in nodes_of.values() for node in nodes}
place = {node.id: (node.location.lon, node.location.lat) for node in osmium.FileProcessor(source, osm.NODE).with_filter(IdFilter(needed))}

# Border edges by latitude, so that a point is compared only with the edges at its height.
BAND = 0.005
bands = defaultdict(list)
for way in border_ways:
    points = [place[node] for node in nodes_of.get(way, ()) if node in place]
    for (x1, y1), (x2, y2) in zip(points, points[1:]):
        for band in range(int(min(y1, y2) / BAND), int(max(y1, y2) / BAND) + 1):
            bands[band].append((x1, y1, x2, y2))


def in_poland(point):
    x, y = point
    return sum((y1 > y) != (y2 > y) and x < x1 + (y - y1) / (y2 - y1) * (x2 - x1) for x1, y1, x2, y2 in bands[int(y / BAND)]) % 2 == 1


def join(ways):
    """Joins ways that share an end into long lines."""
    lines = {number: nodes_of[way] for number, way in enumerate(ways) if len(nodes_of.get(way, ())) > 1}
    ends = defaultdict(set)
    for number, line in lines.items():
        ends[line[0]].add(number)
        ends[line[-1]].add(number)
    result = []
    while lines:
        number, line = next(iter(lines.items()))
        del lines[number]
        for _ in range(2):
            while (following := next((other for other in sorted(ends[line[-1]]) if other in lines), None)) is not None:
                added = lines.pop(following)
                line = line + (added[1:] if added[0] == line[-1] else added[::-1][1:])
            line = line[::-1]
        result.append(line)
    return result


features = []
for route_id, ways in members.items():
    lines = [[place[node] for node in line if node in place] for line in join(ways)]
    lines = [[[round(x, 6), round(y, 6)] for x, y in line] for line in lines if len(line) > 1]
    points = [point for line in lines for point in line]
    sample = points[::max(1, len(points) // 200)]
    if not sample or sum(map(in_poland, sample)) < len(sample) * MIN_SHARE_IN_POLAND:
        continue
    tags = routes[route_id]['tags']
    properties = {'osm_id': str(route_id), 'name': tags.get('name:pl') or tags.get('name'), 'colour': colour_of(tags), **{key: tags.get(key) for key in KEPT_TAGS}}
    features.append({
        'type': 'Feature',
        'properties': {key: value for key, value in properties.items() if value},
        'geometry': {'type': 'MultiLineString', 'coordinates': lines},
    })

with open(output, 'w') as file:
    json.dump({'type': 'FeatureCollection', 'features': features}, file, ensure_ascii=False)
print(f'{len(routes)} relations, {len(absorbed)} sections joined into whole trails, {len(features)} trails in Poland, border points {len(bands) and sum(map(len, bands.values()))}')
