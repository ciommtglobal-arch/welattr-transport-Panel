import ast
import asyncio
import os
from pathlib import Path
import sys
import unittest
from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock, patch
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/'telegram-bot'))
from external_send import guarded_call, live_external_send_allowed, require_live_external_send, guarded_request
BAD=[None,"","false","TRUE","True","1"," true","true ","invalid"]

def functions(path, names, extra):
    tree=ast.parse(path.read_text())
    subset=ast.Module(body=[ast.ImportFrom(module="__future__",names=[ast.alias(name="annotations")],level=0)]+[n for n in tree.body if isinstance(n,(ast.FunctionDef,ast.AsyncFunctionDef)) and n.name in names],type_ignores=[])
    ast.fix_missing_locations(subset)
    ns=dict(guarded_call=guarded_call,live_external_send_allowed=live_external_send_allowed,require_live_external_send=require_live_external_send,**extra)
    exec(compile(subset,str(path),"exec"),ns)
    return ns

class Tests(unittest.IsolatedAsyncioTestCase):
    async def test_gate_zero_and_true_one(self):
        for value in BAD:
            with patch.dict(os.environ,{} if value is None else {"ALLOW_LIVE_EXTERNAL_SEND":value},clear=True):
                send=AsyncMock()
                self.assertFalse(live_external_send_allowed())
                with self.assertRaisesRegex(RuntimeError,"External sending disabled"):
                    await guarded_call(send,"fixture")
                send.assert_not_awaited()
        with patch.dict(os.environ,{"ALLOW_LIVE_EXTERNAL_SEND":"true"},clear=True):
            send=AsyncMock()
            await guarded_call(send,"fixture")
            send.assert_awaited_once_with("fixture")

    async def test_exact_legacy_handler_and_main(self):
        # The old bot is patched separately against 097da251, not replaced by
        # the current 6413387 implementation.
        legacy=Path(os.environ["MMT12_LEGACY_BOT"])
        ns=functions(legacy,{"main","handle_group_message"},{
            "GROUP_ID":1,"LOAD_TOPIC_ID":1,"format_load_card":lambda *_:"synthetic",
            "TOKEN":"synthetic","threading":Mock(),"ApplicationBuilder":Mock(),
            "print":Mock(),"guarded_request":guarded_request})
        update=SimpleNamespace(effective_message=SimpleNamespace(text="test yük",from_user=SimpleNamespace(username="fixture",first_name="fixture")))
        for value in BAD:
            with patch.dict(os.environ,{} if value is None else {"ALLOW_LIVE_EXTERNAL_SEND":value},clear=True):
                send=AsyncMock(); context=SimpleNamespace(bot=SimpleNamespace(send_message=send))
                ns["main"]()
                with self.assertRaisesRegex(RuntimeError,"External sending disabled"):
                    await ns["handle_group_message"](update,context)
                send.assert_not_awaited();ns["ApplicationBuilder"].assert_not_called();ns["threading"].Thread.assert_not_called()
        with patch.dict(os.environ,{"ALLOW_LIVE_EXTERNAL_SEND":"true"},clear=True):
            send=AsyncMock()
            await ns["handle_group_message"](update,SimpleNamespace(bot=SimpleNamespace(send_message=send)))
            send.assert_awaited_once()

    async def test_current_bot_vip_and_pilot_startup(self):
        for name in ["bot","vip_bot"]:
            p=ROOT/'telegram-bot'/f'{name}.py'
            ns=functions(p,{"main"},{"Config":Mock(),"logger":Mock()})
            for value in BAD:
                with patch.dict(os.environ,{} if value is None else {"ALLOW_LIVE_EXTERNAL_SEND":value},clear=True):
                    ns["main"]();ns["Config"].from_env.assert_not_called()
        # Each explicit Telegram transport call is wrapped, including moderator/payment operations.
        for name in ["bot","vip_bot","pilot_mode"]:
            tree=ast.parse((ROOT/'telegram-bot'/f'{name}.py').read_text())
            for node in ast.walk(tree):
                if isinstance(node,ast.Await) and isinstance(node.value,ast.Call) and isinstance(node.value.func,ast.Attribute):
                    f=node.value.func
                    self.assertNotIn(f.attr,{"send_message","reply_text","send_invoice","get_chat_member","delete","ban_chat_member","unban_chat_member","get_updates","get_webhook_info","set_my_commands","get_me","answer","edit_message_text","create_chat_invite_link"})

    async def test_transport_guard_blocks_sdk_bootstrap_and_true_allows_mock(self):
        # Local SDK stub: no installed Telegram package or network required.
        class FakeRequest:
            async def do_request(self,*args,**kwargs):
                return await transport(*args,**kwargs)
        transport=AsyncMock(return_value=(200,b'{}'))
        with patch.dict(sys.modules,{"telegram":SimpleNamespace(),"telegram.request":SimpleNamespace(HTTPXRequest=FakeRequest)}):
            req=guarded_request()
            for value in BAD:
                with patch.dict(os.environ,{} if value is None else {"ALLOW_LIVE_EXTERNAL_SEND":value},clear=True):
                    with self.assertRaisesRegex(RuntimeError,"External sending disabled"):
                        await req.do_request("mock.invalid")
                    transport.assert_not_awaited()
            with patch.dict(os.environ,{"ALLOW_LIVE_EXTERNAL_SEND":"true"},clear=True):
                await req.do_request("mock.invalid")
                transport.assert_awaited_once()
if __name__=="__main__": unittest.main(verbosity=2)
