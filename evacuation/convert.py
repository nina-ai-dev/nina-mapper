"""Offline compilation of a poster observation. No publication or visitor-routing operation."""
import argparse
from hashlib import sha256
import json
from math import dist
from pathlib import Path
from .extract import KINDS, CODES, SCHEMA


def checked(raw):
    def require(ok,message):
        if not ok:
            raise ValueError(message)

    def xy(p,n=2):
        require(isinstance(p,list) and len(p)==n and
                all(type(t) is int and 0<=t<=1000 for t in p),'expected normalized coordinates')

    def name(s,limit):
        require(isinstance(s,str) and len(s)<=limit,'invalid text')

    require(isinstance(raw,dict) and set(raw)==set(SCHEMA['required']),'incomplete observation')
    name(raw['storey'],50)
    for k in ('spaces','exits','assembly','doors','arrows','signs','here','uncertain'):
        require(isinstance(raw[k],list) and len(raw[k])<=256,'invalid '+k)
    for s in raw['spaces']:
        require(isinstance(s,dict) and set(s)=={'box','name','kind'} and s['kind'] in KINDS,'invalid space')
        xy(s['box'],4)
        name(s['name'],50)
        x,y,X,Y=s['box']
        require(x<X and y<Y,'empty or reversed box')
    for s in raw['signs']:
        require(isinstance(s,dict) and set(s)=={'point','code'} and s['code'] in CODES,'unknown sign')
        xy(s['point'])
    for k in ('exits','assembly','here'):
        for p in raw[k]:
            xy(p)
    for k in ('arrows','doors'):
        for line in raw[k]:
            xy(line,4)
            require(line[:2]!=line[2:],'zero-length '+k)
    for s in raw['uncertain']:
        name(s,500)
    return raw


def exit_index(exits,points,passages):
    """Trace backward on printed runs only. Never connect two near misses."""
    records=[]
    for f in exits:
        if f['role'] not in ('exit','assembly_point'):
            continue
        reachable={f['at']}
        ids=set()
        changed=True
        while changed:
            changed=False
            for edge in passages:
                if edge['evidence']=='printed_arrow' and edge['ends_at'] in reachable and edge['id'] not in ids:
                    ids.add(edge['id'])
                    reachable.add(edge['starts_at'])
                    changed=True
        nearby=[edge['id'] for edge in passages if edge['evidence']=='printed_arrow'
                and edge['ends_at']!=f['at'] and dist(points[edge['ends_at']],f['xy'])<=35]
        records.append(dict(at=f['at'],printed_upstream=sorted(ids),nearby_for_review=nearby))
    return records


def compile_floor(response):
    raw=checked(response['raw'])
    width,height=response['width'],response['height']
    if not all(type(v) is int and 0<v<=30000 for v in (width,height)):
        raise ValueError('bad frame')
    factor=min(64/width,80/height)
    cols,rows=max(8,round(width*factor)),max(4,round(height*factor))
    cells=[['?']*cols for _ in range(rows)]
    notes=list(raw['uncertain'])
    labels=[]
    points={}
    def point(p,kind='navigable_point',zone='floor'):
        key=tuple(p)
        if key not in points:
            points[key]=dict(id='p'+str(len(points)+1),type=kind,xy=p,in_zone=zone)
        elif kind!='navigable_point':
            if points[key]['type'] not in ('navigable_point',kind):
                raise ValueError('conflicting endpoint types')
            points[key].update(type=kind,in_zone=zone)
        return points[key]['id']

    def cell(p):
        return [min(cols-1,p[0]*cols//1000),min(rows-1,p[1]*rows//1000)]

    def marker(p,label,cue):
        if len(labels)>=60:
            return
        x,y=cell(p)
        cells[y][x]='.'
        labels.append(dict(point=[x,y],label=label[:50],cue=cue[:100]))

    # Observed and unwitnessed directions are distinct. Share only exact endpoints.
    observed=list(dict.fromkeys(tuple(a) for a in raw['arrows']))
    if len(observed)!=len(raw['arrows']):
        notes.append('Duplicate traces retained in the source only.')
    passages=[]
    for i,edge in enumerate(observed,1):
        a,b=list(edge[:2]),list(edge[2:])
        start,end=point(a),point(b)
        common=dict(state='unsure',public=False,walked=False)
        passages.append(dict(**common,id=f'a{i}',type='escape_passage',starts_at=start,ends_at=end,evidence='printed_arrow'))
        if edge[2:]+edge[:2] not in observed:
            passages.append(dict(**common,id=f'r{i}',type='passage',starts_at=end,ends_at=start,evidence='not_witnessed',reverse_of=f'a{i}'))

    features=[]
    for kind in ('exits','assembly','here'):
        for p in raw[kind]:
            label={'exits':'Exit','assembly':'Assembly point','here':'You are here'}[kind]
            role={'exits':'exit','assembly':'assembly_point','here':'you_are_here'}[kind]
            endpoint={'exits':'exit_point','assembly':'assembly_point','here':'navigable_point'}[kind]
            at=point(p,endpoint,'grounds' if kind=='assembly' else 'floor')
            features.append(dict(type=endpoint,role=role,at=at,xy=p))
            marker(p,label,'Printed mark · verify position')
    if len(raw['here'])!=1:
        notes.append('Set a start manually. No unique position marker.')
    for s in raw['signs']:
        features.append(dict(type='landmark',role='fire_equipment' if s['code'].startswith('F') else
                             ('assembly_sign' if s['code']=='E007' else 'exit_sign'),
                             code=s['code'],xy=s['point']))
    portals=[dict(type='zone_interface',candidate='door',segment=gap,verified=False)
             for gap in raw['doors']]
    spaces=[]
    links=[]
    lifts=[]
    for i,s in enumerate(raw['spaces'],1):
        x,y,X,Y=s['box']
        a,b=cell([x,y])
        c,e=cell([X,Y])
        # Boxes are approximate bounds. No guessed walls or traversable joins.
        for j in range(b+1,e):
            for k in range(a+1,c):
                cells[j][k]='.'
        center=[(x+X)//2,(y+Y)//2]
        label=s['name'].strip() or s['kind'].replace('_',' ')+' '+str(i)
        spaces.append(dict(id=f's{i}',type=s['kind'],name=s['name'],bounds=s['box'],part_of='floor'))
        if s['kind'] in ('stairwell','elevator_shaft'):
            stair=s['kind']=='stairwell'
            carrier=f's{i}' if stair else f'lift{i}'
            if not stair:
                lifts.append(dict(id=carrier,type='elevator',shaft=f's{i}',verified=False))
            # A landing is a local placeholder. An approximate box centre is
            # never evidence that a particular arrow, door or floor connects.
            landing=f'landing{i}'
            points[landing]=dict(id=landing,type='navigable_point',in_zone=f's{i}' if stair else 'floor',
                                 xy=None,verified=False)
            links.append(dict(id=f'v{i}',type='vertical_link',kind='stairs' if stair else 'lift',
                              has_landing=[landing],carried_by=carrier,verified=False))
        marker(center,label,s['kind']+' · approximate extent')
    for i,edge in enumerate(observed,1):
        marker(list(edge[:2]),f'Arrow {i}',f'Printed direction to {cell(edge[2:])} · verify on site')
    for i,gap in enumerate(raw['doors'],1):
        marker([(gap[0]+gap[2])//2,(gap[1]+gap[3])//2],f'Door? {i}','Check this opening in person')
    for s in raw['signs']:
        marker(s['point'],s['code'],'Printed sign · check identification')
    if len(features)+len(spaces)+len(observed)+len(portals)>60:
        notes.append('Card label limit reached. See topology and network for all observations.')
    topology=dict(storey=dict(id='floor',type='storey',label=raw['storey']),spaces=spaces,
                  portals=portals,features=features,vertical_links=links,lifts=lifts)
    if raw['assembly']:
        topology['grounds']=dict(id='grounds',type='place',verified=False)
    index=exit_index(features,{p['id']:p['xy'] for p in points.values()},passages)
    reaching={a for entry in index for a in entry['printed_upstream']}
    nowhere=[e['id'] for e in passages if e['type']=='escape_passage' and e['id'] not in reaching]
    network=dict(points=list(points.values()),passages=passages,by_exit=index,
                 ends_escape=[e['at'] for e in index],flaw_nowhere=nowhere)
    source={k:response[k] for k in ('model','version','prompt_sha256','input_sha256','width','height') if k in response}
    source['observation_sha256']=sha256(json.dumps(raw,sort_keys=True).encode()).hexdigest()
    d=dict(format='nina.floor/1',state='unreviewed',source='picture',floor=raw['storey'],
           name='Evacuation plan · staff review',metres=None,grid=[''.join(r) for r in cells],
           labels=labels,walks=[],active=dict(start=cell(raw['here'][0]) if len(raw['here'])==1 else None,
                                            scale=1,legs=[]),
           evacuation=dict(provenance=source,topology=topology,network=network,uncertain=notes))
    if len(json.dumps(d,ensure_ascii=False).encode())>155000:
        raise ValueError('Draft too large. Inspect a smaller floor region.')
    return d


def write_draft(response,folder):
    draft=compile_floor(response)
    folder=Path(folder)
    folder.mkdir(parents=True,exist_ok=True)
    for key in ('floor','topology','network'):
        data=draft if key=='floor' else dict(state='unreviewed',**{k:draft['evacuation'][k]
                                                        for k in ('provenance','uncertain',key)})
        (folder/(key+'.json')).write_text(json.dumps(data,ensure_ascii=False)+'\n')
    return draft


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('input',type=Path)
    parser.add_argument('folder',type=Path)
    args=parser.parse_args()
    write_draft(json.loads(args.input.read_text()),args.folder)
