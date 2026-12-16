"""Private, offline visual review. Only staff should have access to the generated files."""
from base64 import b64encode
from hashlib import sha256
from html import escape
import json
from pathlib import Path


def write_review(folder, draft, png):
    """Render the raw evidence over the aligned source. Do not infer or repair connections."""
    folder = Path(folder)
    data = draft['evacuation']
    source = data['provenance']
    if sha256(png).hexdigest() != source.get('input_sha256'):
        raise ValueError('Photo does not match the recorded input hash.')
    width, height = source['width'], source['height']
    net, topo = data['network'], data['topology']
    pts = {p['id']: p['xy'] for p in net['points']}
    layers = {'Spaces': [], 'Door candidates': [], 'Signs': [], 'Arrows': [], 'No exit chain': [], 'Endpoints': []}

    def xy(p):
        return p[0]*width/1000, p[1]*height/1000

    def line(a, b):
        x, y = xy(a)
        u, v = xy(b)
        return f'x1="{x}" y1="{y}" x2="{u}" y2="{v}"'

    for s in topo['spaces']:
        a, b = xy(s['bounds'][:2])
        c, d = xy(s['bounds'][2:])
        name = escape(s['name'] or s['type'])
        layers['Spaces'].append(f'<rect x="{a}" y="{b}" width="{c-a}" height="{d-b}"><title>{name}</title></rect>')
    for door in topo['portals']:
        seg = door['segment']
        layers['Door candidates'].append(f'<line {line(seg[:2],seg[2:])}/>')
    for feature in topo['features']:
        x, y = xy(feature['xy'])
        text = feature.get('code', feature['role'])
        layer = 'Signs' if 'code' in feature or feature['type']=='place' else 'Endpoints'
        layers[layer].append(f'<circle cx="{x}" cy="{y}" r="6"/><text x="{x+7}" y="{y-6}">{escape(text)}</text>')
    for edge in net['passages']:
        if edge['evidence'] != 'printed_arrow':
            continue
        a, b = pts[edge['starts_at']], pts[edge['ends_at']]
        i = edge['id']
        layer = 'No exit chain' if i in net['no_exit_chain'] else 'Arrows'
        layers[layer].append(f'<line {line(a,b)}><title>{i} · {a} → {b}</title></line>')

    parts, buttons = [], []
    colors = ['#4861de', '#df8500', '#7b319c', '#00799e', '#e03252', '#095d3e']
    for i, (name, shapes) in enumerate(layers.items()):
        color = colors[i]
        arrow = f'marker-end="url(#tip{i})"' if i in (3,4) else ''
        parts.append(f'<defs><marker id="tip{i}" markerWidth="5" markerHeight="5" refX="5" refY="2.5" orient="auto">'
                     f'<path fill="{color}" d="M0 0L5 2.5L0 5Z"/></marker></defs>'
                     f'<g id="g{i}" stroke="{color}" stroke-width="{4 if i==1 else 2}" fill="none" {arrow}>'
                     + ''.join(shapes) + '</g>')
        buttons.append(f'<label style="color:{color}"><input type="checkbox" data-layer="g{i}" '
                       f'{"checked" if i>=3 else ""}>{name} ({len(shapes)})</label>')

    notes = ''.join(f'<li>{escape(note)}</li>' for note in data['uncertain'])
    html = f"""<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>Arrow review</title>
<style>
body{{margin:1rem auto;max-width:1180px;background:#f6f7fa;color:#192843;font:16px/1.5 system-ui}}
header{{padding:0 12px}} label{{display:inline-block;margin-right:1em;font-weight:600}} svg{{width:100%;background:white}}
text{{fill:#111;paint-order:stroke;stroke:white;stroke-width:3px;font:600 12px system-ui}}
line:hover{{stroke-width:4}} #photo{{opacity:.76}}
</style>
<header><strong>Staff draft · floor {escape(draft['floor'] or 'unknown')} · no route approved</strong>
 · <a href="preview.html#plan">Open editable grid</a>
<div><label><input type="checkbox" data-layer="photo" checked>Photo</label>{''.join(buttons)}</div>
Check each arrowhead against the paper. Red traces have no exact chain to a marked exit. Hover for IDs.</header>
<svg viewBox="0 0 {width} {height}" xmlns="http://www.w3.org/2000/svg">
<image id="photo" href="data:image/png;base64,{b64encode(png).decode()}" width="{width}" height="{height}"/>
{''.join(parts)}</svg>
<header>Check disconnected traces · {', '.join(net['no_exit_chain']) or 'none'}<ul>{notes}</ul></header>
<script>
for(const input of document.querySelectorAll('input')){{
  input.onchange=()=>document.getElementById(input.dataset.layer).style.display=input.checked?'':'none';
  input.onchange();
}}
</script>"""
    folder.joinpath('review.html').write_text(html, encoding='utf-8')
    template = (Path(__file__).resolve().parents[1]/'web/mapper.html').read_text(encoding='utf-8')
    payload = json.dumps(draft).replace('<',r'\u003c')
    embed = f'<main><script type="application/json" id="local-floor">{payload}</script>'
    folder.joinpath('preview.html').write_text(template.replace('<main>', embed, 1), encoding='utf-8')
