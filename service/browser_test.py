"""Loopback-only test server with generated data and an injected extractor."""
import os
from pathlib import Path
import subprocess
import tempfile
from threading import Thread
from werkzeug.serving import make_server
from .test_service import FAKE
from evacuation.test_converter import MOCK
from .smoke import sample
from .app import make_app

with tempfile.TemporaryDirectory() as temp:
    pic=Path(temp)/'test.png'
    pic.write_bytes(sample())
    code=Path(temp)/'staff'
    code.write_text('fixture.'*4)
    code.chmod(0o600)
    with make_server('127.0.0.1',0,lambda e,s:[]) as server:
        base=f'http://127.0.0.1:{server.server_port}'
        server.app=make_app(base,staff_file=code,extractor=lambda png:FAKE,observe=lambda *args,**kwargs:MOCK)
        thread=Thread(target=server.serve_forever,daemon=True)
        thread.start()
        try:
            subprocess.run(['node',str(Path(__file__).with_name('test_phone.cjs'))],check=True,
                           env={**os.environ,'MAPPER_TEST_BASE':base,'MAPPER_TEST_PICTURE':str(pic)},timeout=40)
            server.app=make_app(base,staff_file=code,local_staff=True,extractor=lambda png:FAKE,observe=lambda *args,**kwargs:MOCK)
            subprocess.run(['node',str(Path(__file__).with_name('test_local.cjs'))],check=True,
                           env={**os.environ,'MAPPER_TEST_BASE':base,'MAPPER_TEST_PICTURE':str(pic)},timeout=40)
            server.app=make_app(base,staff_file=code,editor_lan=True,observe=lambda *args,**kwargs:MOCK)
            subprocess.run(['node',str(Path(__file__).with_name('test_capture.cjs'))],check=True,
                           env={**os.environ,'MAPPER_TEST_BASE':base,'MAPPER_TEST_PICTURE':str(pic)},timeout=40)
        finally:
            server.shutdown()
            thread.join()
