"""Strict, default-off Telegram transport policy (no token or network needed)."""
import os

def live_external_send_allowed():
    return os.environ.get("ALLOW_LIVE_EXTERNAL_SEND") == "true"

def require_live_external_send():
    if not live_external_send_allowed():
        raise RuntimeError("External sending disabled (ALLOW_LIVE_EXTERNAL_SEND).")

async def guarded_call(method, *args, **kwargs):
    require_live_external_send()
    return await method(*args, **kwargs)

def guarded_request():
    # Lazy import keeps the policy independently testable with no Telegram SDK.
    from telegram.request import HTTPXRequest
    class GuardedRequest(HTTPXRequest):
        async def do_request(self, *args, **kwargs):
            require_live_external_send()
            return await super().do_request(*args, **kwargs)
    return GuardedRequest()
