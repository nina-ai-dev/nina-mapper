"""Invented data only. No credentials, internet access or model required."""
import copy
import json
from pathlib import Path
import subprocess
import tempfile
from hashlib import sha256
from unittest.mock import patch
from PIL import Image
from .extract import request, prepare
from .review import write_review
import unittest

from .convert import compile_floor, write_draft
from .score import score, along

MOCK={'width':1000,'height':650,'raw':{
    'storey':'G','spaces':[{'name':'A','kind':'room','box':[0,0,500,700]},
                           {'name':'Hall','kind':'hallway','box':[500,0,900,700]}],
    'exits':[[800,600]], 'assembly':[[930,810]],'here':[[220,100]],
    'signs':[{'code':'F001','point':[190,200]},{'code':'E007','point':[930,810]},
             {'code':'E002','point':[800,600]},{'code':'E001','point':[81,423]}],
    'arrows':[[220,100,800,100],[800,100,800,600]],
    'doors':[[500,90,500,130]],'uncertain':['Obscured wall at left']}}
ROOT=Path(__file__).resolve().parents[1]


class Plans(unittest.TestCase):
    def setUp(self):
        self.data=copy.deepcopy(MOCK)
        self.raw=self.data['raw']

    def build(self):
        return compile_floor(self.data)['evacuation']

    def test_staff_review(self):
        with tempfile.TemporaryDirectory() as temp:
            path=Path(temp)
            photo=path/'test.png'
            Image.new('RGB',(90,60),'white').save(photo)
            self.raw['storey']='</script><img src=x>'
            self.raw['here']=[]
            with patch('service.vision.extract',return_value=self.raw) as send:
                result=request(photo,'v2','gemini-3.6-flash')
            png,w,h=prepare(photo)
            self.assertEqual(send.call_args.args[0],png)
            self.assertEqual((w,h),(90,60))
            self.assertEqual(result['input_sha256'],sha256(png).hexdigest())
            self.assertEqual(send.call_args.kwargs['prompt'],(ROOT/'evacuation/v2.txt').read_text())
            draft=write_draft(result,path)
            with self.assertRaises(ValueError):
                write_review(path,draft,b'wrong picture')
            write_review(path,draft,png)
            for name in ('preview.html','review.html'):
                self.assertNotIn(self.raw['storey'],(path/name).read_text())
            self.assertIn('id="local-floor"',(path/'preview.html').read_text())
            self.assertEqual((path/'review.html').read_text().count('<line '),3)

    def test_repeated_plan(self):
        self.data['input_sha256']='a'*64
        first=self.build()['provenance']
        self.raw['arrows']=[]
        second=self.build()['provenance']
        self.assertEqual(first['root'],second['root'])
        self.assertNotEqual(first['observation_sha256'],second['observation_sha256'])

    def test_graph(self):
        result=self.build()
        net=result['network']
        a,b=net['passages']
        self.assertEqual(a['ends_at'],b['starts_at'])
        self.assertEqual({p['source'] for p in net['passages']},{'plan'})
        self.assertEqual(result['provenance']['trust'],0.65)
        self.assertEqual(result['provenance']['id_scope'],'observation')
        self.assertFalse(any(p['walked'] or p['public'] for p in net['passages']))
        self.assertEqual(net['by_exit'][0]['printed_upstream'],['a1','a2'])
        t=result['topology']
        self.assertEqual(len(t['portals']),1)
        self.assertEqual(len([s for s in t['features'] if s['role']=='exit']),1)
        self.assertEqual({s['code'] for s in t['features'] if 'code' in s},{'F001','E007','E001','E002'})
        self.assertTrue(result['uncertain'])

    def test_ontology(self):
        self.raw['spaces'][0]['kind']='stairwell'
        self.raw['spaces'][1]['kind']='elevator_shaft'
        out=self.build()
        net=out['network']
        pts={p['id']:p for p in net['points']}
        self.assertTrue(all(p['in_zone'] for p in pts.values()))
        self.assertEqual([pts[e['at']]['type'] for e in net['by_exit']],['exit_point'])
        self.assertIn(dict(type='place',role='outdoor_place',xy=[930,810]),out['topology']['features'])
        self.assertEqual([p['type'] for p in net['passages']],['passage']*2)
        self.assertEqual({p['state'] for p in net['passages']},{'unsure'})
        self.assertFalse(net['no_exit_chain'])
        links=out['topology']['vertical_links']
        self.assertEqual([l['kind'] for l in links],['stairs','lift'])
        for link in links:
            self.assertEqual(len(link['has_landing']),1)
            self.assertIsNone(pts[link['has_landing'][0]]['xy'])

    def test_disconnected_cycle(self):
        self.raw['arrows'] += [[100,100,200,100],[200,100,100,100],[200,200,930,810]]
        self.assertEqual(self.build()['network']['no_exit_chain'],['a3','a4','a5'])

    def test_no_invented_gap_or_door(self):
        self.raw['arrows'][1][-1]=595
        self.raw['doors']=[]
        result=self.build()
        self.assertEqual(result['topology']['portals'],[])
        self.assertEqual(result['network']['by_exit'][0]['printed_upstream'],[])
        self.assertEqual(result['network']['by_exit'][0]['nearby_for_review'],['a2'])
        self.raw['arrows']=[]
        self.assertFalse(self.build()['network']['passages'])

    def test_no_guessing_start(self):
        for here in ([],[[100,100],[300,300]]):
            self.raw['here']=here
            self.assertIsNone(compile_floor(self.data)['active']['start'])

    def test_reverse_drawn_and_duplicate(self):
        self.raw['arrows']=[[10,20,30,40],[30,40,10,20],[30,40,10,20]]
        edges=self.build()['network']['passages']
        self.assertEqual([p['evidence'] for p in edges],['printed_arrow']*2)

    def test_adversarial(self):
        for k,bad in [('spaces',[{'name':'A','kind':'room','box':[5,1,1,5]}]),
                      ('arrows',[[999,0,1010,0]]),('arrows',[[1,1,1,1]]),
                      ('doors',[[1,2,3,False]]),('here',[[-1,0]]),
                      ('signs',[{'code':'F000','point':[100,100]}]),('state','published')]:
            with self.subTest(k=k),self.assertRaises(ValueError):
                compile_floor(dict(MOCK,raw={**MOCK['raw'],k:bad}))

    def test_draft_roundtrip(self):
        with tempfile.TemporaryDirectory() as temp:
            path=Path(temp)
            out=write_draft(self.data,path)
            subprocess.run(['node','walk/convert.cjs',str(path/'floor.json'),str(path/'readback')],
                           cwd=ROOT,check=True,capture_output=True)
            self.assertEqual(out,json.loads((path/'readback/floor.json').read_text()))
            self.assertEqual(out['state'],'unreviewed')
            self.assertNotIn('+',''.join(out['grid']))
            self.assertEqual(json.loads((path/'network.json').read_text())['network'],out['evacuation']['network'])

    def test_matching(self):
        self.assertFalse(along([10,0,0,0],[0,0,10,0]))
        self.raw['arrows']*=2
        g=dict(room=[[250,350]],hallway=[],elevator_shaft=[],stairwell=[],exits=[[800,600]],
               arrows=[[220,100,800,100],[800,600,800,100]])
        m=score(g,self.raw)
        self.assertEqual((m['space'],m['exit'],m['tp'],m['pred'],m['truth']),(1,1,1,4,2))
