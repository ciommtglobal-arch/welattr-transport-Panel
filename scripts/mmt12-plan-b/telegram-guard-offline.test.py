import asyncio, importlib.util, os, unittest
from unittest.mock import patch, AsyncMock
spec=importlib.util.spec_from_file_location("external_send","telegram-bot/external_send.py")
mod=importlib.util.module_from_spec(spec);spec.loader.exec_module(mod)
class TelegramOffline(unittest.IsolatedAsyncioTestCase):
 async def test_false_missing_invalid_zero_calls(self):
  mock=AsyncMock()
  for val in ["false",None,"TRUE","true ","1",""]:
   with patch.dict(os.environ,{},clear=True):
    if val is not None: os.environ["ALLOW_LIVE_EXTERNAL_SEND"]=val
    self.assertFalse(mod.live_external_send_allowed())
    with self.assertRaisesRegex(RuntimeError,"External sending disabled"):
     await mod.guarded_call(mock)
  self.assertEqual(mock.await_count,0)
  print("PY_GUARD_BLOCKED_EXTERNAL_CALLS=0")
 async def test_exact_true_mock_only(self):
  mock=AsyncMock(return_value="ok")
  with patch.dict(os.environ,{"ALLOW_LIVE_EXTERNAL_SEND":"true"},clear=True):
   self.assertEqual(await mod.guarded_call(mock),"ok")
  self.assertEqual(mock.await_count,1)
if __name__=="__main__": unittest.main(verbosity=2)
