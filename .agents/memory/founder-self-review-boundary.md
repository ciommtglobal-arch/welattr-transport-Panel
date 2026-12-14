---
name: Founder self-review boundary
description: Security boundary for the founder-approved business verification path.
---

The founder self-review exception must be tied to an explicitly allowlisted Clerk identity and limited to that identity's own business profile; ordinary staff review remains separate. Development and Production identities must resolve independently: confirmed Replit Development uses only its dedicated identity setting, while Production keeps its existing allowlist. Never infer founder authority from email, staff role, Telegram, or client input.

**Why:** The founder chose to approve the initial company verification, but allowing any profile owner to self-approve would bypass business verification and could grant trust to unrelated accounts. Development and Production Clerk user IDs can differ even for the same person; sharing one identity mapping can lock out the real Development owner or change Production authorization.

**How to apply:** Keep the allowlist environment-specific, expose only the B2B verification review path, and reject founder attempts to change another owner's profile. Confirm Development from Replit's runtime-managed Development domain and absence of its published-deployment marker; fail closed when the environment is ambiguous. Require the project owner to verify the account and the Development-only setting scope before entering the identity. Never log or ask the user to share the raw identity value.