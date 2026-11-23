# Manual Gemini review (development only)

From `/staff/gemini`, use the review links to open Gmail intake, corporate follow-up or the Communication Desk. Select a saved item, open **Gemini · Bağımsız inceleme**, and choose a topic. A Gmail intake row must already be linked to an existing follow-up case. The app reads the stored queue record only and never contacts the mailbox from this feature.

The packet is constructed entirely from fixed redacted text on the server. It contains a general case category and a checklist question; it does not contain any source fields, identifiers, email or attachments. Review the exact text before using the copy button. If using a separate Gemini session, paste only this packet there. No external navigation or API request is made by MMT Connect. Paste only a redacted response back into the selected review. This is a founder-entered, unverified attribution to Gemini, not proof of the provider or model.

The selected target, creation time, packet, pasted reply, reply time and final CIO decision are stored in the development database. Case history includes reviews created from Gmail records linked to it at review creation; changing a Gmail case link does not migrate existing reviews. The decision applies solely to the immutable pasted reply, not the underlying task/case or an external action. A revision requires a new review.

The existing corporate follow-up route enforces both the authenticated founder identity and the verified development database target. The Communication Desk provider/write gate and Gmail OAuth/attachment controls are unchanged. The development-only SQL file is `lib/db/migrations/20261125_founder_manual_gemini_reviews.sql`; do not apply it to production.
