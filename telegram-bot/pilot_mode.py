"""Private, allowlisted TEST pilot. No database access or group publication."""

from __future__ import annotations

from external_send import guarded_call, guarded_request, require_live_external_send, live_external_send_allowed

import asyncio
import logging
import os
from typing import Protocol

from telegram import Update
from telegram.error import TelegramError
from telegram.ext import Application, CommandHandler, ContextTypes

from pilot_report import DEFAULT_SUMMARY_PATH, get_pilot_report_text

logger = logging.getLogger("mmt-telegram-pilot")
PILOT_REFERENCE = "UKR-MERSİN-NARENCİYE-001"
PILOT_REPORT_ENABLED_ENV = "TELEGRAM_PILOT_REPORT_ENABLED"


class PilotConfig(Protocol):
    token: str
    contact_admin_ids: frozenset[int]


def _is_authorized_private_update(
    update: Update, context: ContextTypes.DEFAULT_TYPE,
) -> bool:
    chat = update.effective_chat
    user = update.effective_user
    message = update.effective_message
    allowed = context.bot_data.get("pilot_allowed_users", frozenset())
    return bool(
        chat is not None and user is not None and message is not None
        and chat.type == "private" and chat.id == user.id
        and user.id in allowed
    )


async def pilot_command(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    if not _is_authorized_private_update(update, context):
        return
    message = update.effective_message
    await guarded_call(message.reply_text,
        "MMT GLOBAL — ÖZEL TEST PİLOTU\n\n"
        f"Dosya: {PILOT_REFERENCE}\n"
        "Bot: özel sohbet TEST modu açık.\n"
        "Gerçek müşteri / sevkiyat / sözleşme / ticari onay: oluşturulmaz.\n"
        "Grup yayını, moderasyon ve ödeme bildirimi: kapalı.\n\n"
        "Lojistik dosyası tamamlandı: BU KOMUT DOĞRULAMAZ.\n"
        "Dosyaya bağlı TEST daveti, görev teslimi, korunan çıktı "
        "revizyonları ve işlem geçmişi ayrı TEST çalışma alanındadır.\n"
        "Kalıcı TEST kaydı ve kullanıcı akışı bu komutla doğrulanmaz.\n\n"
        "Bu komut veritabanını okumaz veya değiştirmez. "
        "MMT Connect erişimi ve yetkileri mevcut Clerk oturumuyla "
        "kontrol edilmeye devam eder.\n"
        "Önizlemede /staff/test-lojistik çalışma alanını açın. "
        "Telegram komutu Clerk oturumu veya dosya yetkisi yerine geçmez."
    )


async def pilot_report_command(
    update: Update, context: ContextTypes.DEFAULT_TYPE,
) -> None:
    if not _is_authorized_private_update(update, context):
        return
    message = update.effective_message
    enabled = os.getenv(PILOT_REPORT_ENABLED_ENV, "").strip().lower() == "true"
    await guarded_call(message.reply_text,
        get_pilot_report_text(enabled=enabled, path=DEFAULT_SUMMARY_PATH)
    )


async def safe_error(_update: object, context: ContextTypes.DEFAULT_TYPE) -> None:
    # Provider error strings can contain token-bearing request URLs.
    logger.warning("Pilot command failed (%s).", type(context.error).__name__)


def build_pilot_application(config: PilotConfig) -> Application:
    require_live_external_send()
    if os.getenv("REPLIT_DEPLOYMENT") or os.getenv("NODE_ENV") == "production":
        raise RuntimeError("The TEST pilot must not run in production.")
    if not config.contact_admin_ids:
        raise RuntimeError("The private TEST pilot requires configured recipients.")
    application = Application.builder().request(guarded_request()).get_updates_request(guarded_request()).token(config.token).build()
    application.bot_data["pilot_allowed_users"] = config.contact_admin_ids
    application.add_handler(CommandHandler(["start", "help", "pilot"], pilot_command))
    application.add_handler(CommandHandler("pilotrapor", pilot_report_command))
    application.add_error_handler(safe_error)
    return application


async def run_pilot(config: PilotConfig) -> None:
    application = build_pilot_application(config)
    async with application:
        # run_polling()/Updater bootstrap can delete an existing webhook.
        # Use explicit get_updates instead, and refuse webhook conflicts.
        hook = await guarded_call(application.bot.get_webhook_info)
        if hook.url:
            raise RuntimeError("Existing webhook preserved; TEST polling not started.")
        if hook.pending_update_count:
            raise RuntimeError("Pending updates preserved; review required before TEST polling.")
        await application.start()
        logger.info(
            "Private TEST pilot started. Group publication and moderation disabled."
        )
        offset = None
        try:
            while True:
                try:
                    updates = await guarded_call(application.bot.get_updates,
                        offset=offset, timeout=25, allowed_updates=["message"],
                    )
                except TelegramError as exc:
                    logger.warning("TEST polling paused (%s).", type(exc).__name__)
                    await asyncio.sleep(10)
                    continue
                for update in updates:
                    await application.process_update(update)
                    offset = update.update_id + 1
        finally:
            await application.stop()
