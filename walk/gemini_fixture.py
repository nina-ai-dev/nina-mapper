"""The browser's compileFloor (walk/gemini.js) against the host's compile_floor: invented observations, compiled
here, written to walk/testdata/gemini-parity.json; walk/test_gemini.cjs compiles the same in JS and compares.
Run from the repository root: python3 walk/gemini_fixture.py"""
import copy
import sys
import json
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from evacuation.convert import compile_floor
from evacuation.test_converter import MOCK

RICH = {'width': 1200, 'height': 800, 'raw': {
    'storey': '1', 'spaces': [
        {'name': '101', 'kind': 'room', 'box': [40, 60, 380, 420]},
        {'name': '', 'kind': 'hallway', 'box': [380, 60, 620, 940]},
        {'name': 'Stair A', 'kind': 'stairwell', 'box': [620, 60, 800, 300]},
        {'name': '', 'kind': 'elevator_shaft', 'box': [640, 320, 760, 420]},
        {'name': 'Kitchen', 'kind': 'room', 'box': [620, 500, 960, 900]}],
    'exits': [[700, 80], [990, 700]], 'assembly': [], 'here': [[200, 300], [500, 500]],
    'signs': [{'code': 'F005', 'point': [400, 450]}],
    'arrows': [[200, 300, 500, 300], [500, 300, 500, 100], [500, 100, 700, 80], [500, 300, 500, 100], [520, 600, 990, 700]],
    'doors': [[380, 200, 380, 260], [620, 640, 620, 700]], 'uncertain': []}}

def strip(d):
    d = copy.deepcopy(d)
    d['evacuation'].pop('provenance')  # its hashes are the host's (SHA-256), the browser's its own mark
    return d

cases = [dict(name=n, response=r, floor=strip(compile_floor(copy.deepcopy(r)))) for n, r in (('mock', MOCK), ('rich', RICH))]
Path(__file__).with_name('testdata').joinpath('gemini-parity.json').write_text(json.dumps(cases, ensure_ascii=False, indent=1) + '\n')
