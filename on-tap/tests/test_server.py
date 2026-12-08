import copy
import json
import sys
import tempfile
import threading
import unittest
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import Request, urlopen
from http.server import ThreadingHTTPServer

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from server import Store, empty_state, load_catalog, make_handler, validate_state, without_intro_ml, migrate_progress


class AppTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.catalog, cls.media = load_catalog(Path(__file__).resolve().parents[2])

    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.path = Path(self.temp.name) / 'progress.sqlite3'
        self.store = Store(self.path)

    def tearDown(self):
        self.temp.cleanup()

    def test_catalog_and_offline_media(self):
        self.assertEqual([s['id'] for s in self.catalog['subjects']], ['CNPM', 'SystemDesign'])
        self.assertEqual([len(s['questions']) for s in self.catalog['subjects']], [1312,503])
        self.assertFalse(any('/IntroML/' in url for url in self.media))
        self.assertEqual(sum(len(s['essays']) for s in self.catalog['subjects']), 93)
        self.assertTrue(self.media)
        def visit(value):
            if isinstance(value,dict):
                if 'src' in value:
                    self.assertIn(value['src'], self.media)
                for v in value.values(): visit(v)
            elif isinstance(value,list):
                for v in value: visit(v)
        visit(self.catalog)

    def test_persists_across_restart_and_prevents_stale_overwrite(self):
        state = empty_state()
        q = self.catalog['subjects'][0]['questions'][0]
        state['sessions'].append({'id':'session-one','subject':'CNPM','mode':'practice','ids':[q['id']], 'cursor':0,'title':'Test',
            'startedAt':'2026-12-08T03:00:00Z','finishedAt':None,'deadline':None,'drafts':{q['id']:['A']},
            'results':{q['id']:{'selected':['A'],'correct':False,'at':'2026-12-08T03:00:02Z'}}})
        state['notes']['CNPM:'+q['id']] = 'Ghi chú tiếng Việt'
        validate_state(state,self.catalog)
        self.assertEqual(self.store.write(0,state),1)
        reopened=Store(self.path)
        self.assertEqual(reopened.read(),{'revision':1,'state':state})
        self.assertIsNone(reopened.write(0,empty_state()))
        self.assertEqual(reopened.read()['state'],state)

    def test_removing_intro_ml_preserves_supported_progress_and_full_backup(self):
        original = empty_state()
        for subject in self.catalog['subjects']:
            q = subject['questions'][0]
            selected = [q['options'][0]['id']]
            correct = q['gradable'] and set(selected) == set(q['correctAnswers'])
            original['sessions'].append({
                'id': 'session-' + subject['id'], 'subject': subject['id'], 'mode': 'practice',
                'ids': [q['id']], 'cursor': 0, 'title': 'Existing progress',
                'startedAt': '2026-12-08T03:00:00Z', 'finishedAt': None, 'deadline': None,
                'drafts': {q['id']: selected},
                'results': {q['id']: {'selected': selected, 'correct': correct, 'at': '2026-12-08T03:00:02Z'}},
            })
            key = subject['id'] + ':' + q['id']
            original['bookmarks'].append(key)
            original['notes'][key] = 'Preserve ' + subject['id']
            original['essayDone'].append(subject['id'] + ':' + subject['essays'][0]['id'])
        original['sessions'].append({'id': 'legacy-ml', 'subject': 'IntroML', 'ids': ['old-question']})
        original['bookmarks'].append('IntroML:old-question')
        original['notes']['IntroML:old-question'] = 'Legacy ML note'
        original['essayDone'].append('IntroML:old-essay')
        expected = copy.deepcopy(original)
        expected['sessions'] = expected['sessions'][:2]
        expected['bookmarks'] = expected['bookmarks'][:2]
        expected['notes'].pop('IntroML:old-question')
        expected['essayDone'] = expected['essayDone'][:2]
        untouched = copy.deepcopy(original)
        normalized = without_intro_ml(original)
        self.assertEqual(normalized, expected)
        self.assertEqual(original, untouched, 'Normalizing a backup must not mutate the input')
        validate_state(normalized, self.catalog)
        self.assertEqual(self.store.write(0, original), 1)
        migrate_progress(self.store, self.catalog)
        backup = self.path.with_name('progress.before-two-subjects-r1.json')
        self.assertEqual(json.loads(backup.read_text(encoding='utf-8')), original)
        migrated = self.store.read()
        self.assertEqual(migrated['state'], expected)
        self.assertEqual(migrated['revision'], 2)
        migrate_progress(self.store, self.catalog)
        self.assertEqual(self.store.read(), migrated, 'Repeated starts must not modify progress again')
        self.assertEqual(list(self.path.parent.glob('*.before-two-subjects-*.json')), [backup])

    def test_migration_resumes_with_matching_backup(self):
        legacy = empty_state()
        legacy['goal'] = 40
        legacy['sessions'] = [{'id': 'legacy-ml', 'subject': 'IntroML'}]
        self.store.write(0, legacy)
        backup = self.path.with_name('progress.before-two-subjects-r1.json')
        backup.write_text(json.dumps(legacy), encoding='utf-8')
        before = backup.read_bytes()
        self.assertEqual(migrate_progress(self.store, self.catalog), backup)
        self.assertEqual(backup.read_bytes(), before, 'An existing full backup must be reused unchanged')
        self.assertEqual(self.store.read()['state'], {**empty_state(), 'goal': 40})

    def test_rejects_corrupt_backups(self):
        for patch in ({'version':2},{'goal':0},{'notes':{'invalid':'x'}},{'bookmarks':['invalid']},{'sessions':[{}]}):
            state={**empty_state(),**patch}
            with self.subTest(patch=patch),self.assertRaises((ValueError,TypeError)):
                validate_state(state,self.catalog)

    def test_http_backup_restore_and_local_only_access(self):
        server=ThreadingHTTPServer(('127.0.0.1',0),make_handler(self.catalog,self.media,self.store))
        thread=threading.Thread(target=server.serve_forever,daemon=True);thread.start()
        base=f'http://127.0.0.1:{server.server_port}'
        def request(path,body=None,headers=None):
            data=None if body is None else json.dumps(body).encode()
            return urlopen(Request(base+path,data=data,headers=headers or {}),timeout=5)
        try:
            with request('/') as response:
                self.assertIn('Góc ôn tập',response.read().decode())
            state=empty_state();state['goal']=40
            with request('/api/state',{'revision':0,'state':state}) as response:
                self.assertEqual(json.load(response)['revision'],1)
            with request('/api/backup') as response:
                exported=json.load(response)
                self.assertIn('attachment',response.headers['Content-Disposition'])
            with request('/api/state',{'revision':1,'state':exported}) as response:
                self.assertEqual(json.load(response)['revision'],2)
            for path,body,headers,code in [('/api/state',{'revision':0,'state':state},{},409),('/api/state',{'revision':2,'state':{'version':7}},{},400),('/api/state',{'revision':2,'state':state},{'Origin':'https://example.com'},403),('/server.py',None,{},404),('/api/state',None,{'Host':'evil.invalid'},403)]:
                with self.subTest(path=path,code=code), self.assertRaises(HTTPError) as error:
                    request(path,body,headers)
                self.assertEqual(error.exception.code,code)
            media_url=next(iter(self.media))
            with request(media_url) as response:
                self.assertEqual(response.read(),self.media[media_url].read_bytes())
            self.assertEqual(self.store.read()['state']['goal'],40)
        finally:
            server.shutdown();server.server_close();thread.join()


if __name__ == '__main__':
    unittest.main()
