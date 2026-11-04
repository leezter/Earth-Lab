import io,json,os,ssl,tempfile,threading,unittest,urllib.request,urllib.error
from unittest.mock import patch
import network_runtime as runtime
import place_search


class NetworkRuntimeTests(unittest.TestCase):
    def test_expired_keylog_target_does_not_disable_certificate_checks(self):
        with tempfile.TemporaryDirectory() as directory,patch.dict(os.environ,{'SSLKEYLOGFILE':directory}):
            with self.assertRaises(OSError):ssl.create_default_context()
            self.assertTrue(runtime.configure())
            context=ssl.create_default_context()
            self.assertTrue(context.check_hostname)
            self.assertEqual(context.verify_mode,ssl.CERT_REQUIRED)

    def test_search_outage_does_not_cache_failure_or_hold_lock(self):
        place_search.search.cache_clear()
        result={'features':[{'geometry':{'coordinates':[-1.8595,53.7274]},'properties':{'name':'North Bridge','city':'Halifax'}}]}
        with patch.object(place_search.time,'sleep'),patch.object(place_search.urllib.request,'urlopen',side_effect=[OSError('Controlled outage'),io.BytesIO(json.dumps(result).encode())]) as fetch:
            with self.assertRaises(runtime.SourceUnavailable):place_search.search('North Bridge Halifax')
            self.assertFalse(place_search.LOCK.locked())
            self.assertEqual(place_search.search('North Bridge Halifax')[0]['label'],'North Bridge, Halifax')
            self.assertEqual(fetch.call_count,2)

    def test_search_outage_returns_json_503(self):
        from batch_server import Handler,baseline
        server=baseline.Server(('127.0.0.1',0),Handler)
        worker=threading.Thread(target=server.serve_forever,daemon=True);worker.start()
        try:
            with patch.object(place_search,'search',side_effect=runtime.SourceUnavailable('Location search')):
                with self.assertRaises(urllib.error.HTTPError) as caught:
                    urllib.request.urlopen('http://127.0.0.1:'+str(server.server_port)+'/api/search?q=controlled')
                self.assertEqual(caught.exception.code,503)
                data=json.loads(caught.exception.read())
                self.assertTrue(data['retryable']);self.assertIn('Location search',data['error'])
        finally:server.shutdown();server.server_close();worker.join()

if __name__=='__main__':unittest.main()
