"""One-to-one, order-independent landmark and arrow matching in the original image frame."""
from collections import Counter
import json
from math import dist
from pathlib import Path
import argparse

from .extract import KINDS
from .convert import checked


def matches(actual, expected, eligible):
    """Maximum-cardinality bipartite matching. A repeated detection cannot earn two hits."""
    used={}
    def place(i,seen):
        for j,g in enumerate(expected):
            if j in seen or not eligible(actual[i],g):
                continue
            seen.add(j)
            if j not in used or place(used[j],seen):
                used[j]=i
                return True
        return False
    return sum(place(i,set()) for i in range(len(actual)))


def along(line,ref):
    # Both ends must align, and the dot product must be positive with an
    # angle <= 45 degrees. This also distinguishes short reverse arrows.
    a,b,c,d=line
    x,y,z,w=ref
    dx,dy=c-a,d-b
    ux,uy=z-x,w-y
    dot=dx*ux+dy*uy
    return (dot>0 and dot>=abs(dx*uy-dy*ux) and
            dist((a,b),(x,y))<=65 and dist((c,d),(z,w))<=65)


def score(g,raw):
    labelled=[(k,p) for k in KINDS for p in g[k]]
    predictions=[]
    for s in raw['spaces']:
        x,y,a,b=s['box']
        predictions.append((s['kind'],[(x+a)/2,(y+b)/2]))
    exits=raw['exits']
    edges=raw['arrows']
    return Counter(space=matches(predictions,labelled,lambda a,b:a[0]==b[0] and dist(a[1],b[1])<=50),
                   actual=len(labelled),sp_found=len(predictions),
                   exit=matches(exits,g['exits'],lambda a,b:dist(a,b)<=45),
                   exits=len(g['exits']),ex_found=len(exits),
                   tp=matches(edges,g['arrows'],along),pred=len(edges),truth=len(g['arrows']))


def summary(n):
    def ratio(den):
        return f"{100*n['tp']/n[den]:.1f}%" if n[den] else '—'
    return (f"{n['space']}/{n['actual']} ({n['sp_found']}) | {n['exit']}/{n['exits']} ({n['ex_found']}) | "
            f"{n['tp']}/{n['pred']}/{n['truth']} | {ratio('pred')} | {ratio('truth')}")


if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('gold',type=Path)
    parser.add_argument('prefix',nargs='+')
    parser.add_argument('--paired',action='store_true',help='Only score plans present under every prefix')
    args=parser.parse_args()
    gold=json.loads(args.gold.read_text())
    if args.paired:
        gold={k:v for k,v in gold.items() if all((args.gold.parent/(p+'-'+k+'.json')).exists()
                                                 for p in args.prefix)}
    for prefix in args.prefix:
        total=Counter()
        for name,g in gold.items():
            f=args.gold.parent/(prefix+'-'+name+'.json')
            if not f.exists():
                print('|',prefix,'|',name,'| missing | — | — | — | — |')
                continue
            raw=checked(json.loads(f.read_text())['raw'])
            counts=score(g,raw)
            print('|',prefix,'|',name,'|',summary(counts),'|')
            total+=counts
        print('|',prefix,'| scored |',summary(total),'|')
