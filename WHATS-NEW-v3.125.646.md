# v3.125.646

- Tag Needs Agents: TL rows now have a checkbox and an Add button too (adds the TL to the form with the suggested qty).
- Fixed 8 buttons that did nothing because the strict security policy blocks inline handlers: Print / PDF (Insights), Print Voucher, the "Retry now" buttons on the connection screens, the public form Retry buttons and the phone-link click guards.
- Security hardening: settings merge ignores `__proto__` keys; optional TRUSTED_PROXY_HOPS setting for client-IP detection (default unchanged); a startup warning when TAG_SHEET_ID is not set.
- `npm run check` now syntax-checks every root module. New test blocks inline event handlers from coming back.
- Test fix: Agent Board test used an old heading text.
