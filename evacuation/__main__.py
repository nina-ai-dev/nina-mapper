"""Build a private staff draft. Only --send-to-gemini makes a network request."""
import argparse
import json
from hashlib import sha256
from pathlib import Path
from .convert import write_draft
from .extract import request, prepare
from .review import write_review


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('picture',type=Path)
    parser.add_argument('folder',type=Path)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument('--send-to-gemini',action='store_true')
    mode.add_argument('--observation',type=Path,help='Reuse a saved response or manual transcription offline.')
    parser.add_argument('--version',choices=['v1','v2','v3'],default='v2')
    parser.add_argument('--model',choices=['gemini-3.8-flash','gemini-3.6-flash'],default='gemini-3.6-flash')
    args = parser.parse_args()
    if args.folder.exists():
        parser.error('Choose a new private output directory.')
    if args.send_to_gemini:
        response = request(args.picture,args.version,args.model)
    else:
        response = json.loads(args.observation.read_text())
    png,w,h = prepare(args.picture)
    if response.get('model') == 'manual':
        # Manual annotations use the upright original PNG frame, without resizing.
        from PIL import Image
        with Image.open(args.picture,formats=['PNG']) as src:
            w,h = src.size
        png = args.picture.read_bytes()
    if (w,h) != (response.get('width'),response.get('height')) or sha256(png).hexdigest() != response.get('input_sha256'):
        parser.error('Photo or dimensions differ from the observation.')
    args.folder.mkdir(mode=0o700,parents=True)
    (args.folder/'observation.json').write_text(json.dumps(response,ensure_ascii=False,indent=2))
    draft = write_draft(response,args.folder)
    write_review(args.folder,draft,png)
    print(args.folder.resolve()/'review.html')


if __name__ == '__main__':
    main()
