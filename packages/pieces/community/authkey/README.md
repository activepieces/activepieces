# Authkey

Send SMS, WhatsApp, voice calls and email, and send and verify OTPs through [Authkey.io](https://authkey.io).

## Connect

1. Log in to the [Authkey console](https://console.authkey.io/login).
2. Open **My Account > Profile** and copy your **Authkey**.
3. Paste it as the **API Key**. The key is checked against the balance endpoint when you save the connection.

## Actions

| Action | What it does | Authkey API |
| --- | --- | --- |
| Send SMS | Free-text SMS with sender ID, DLT entity and template IDs, Unicode, and optional parallel or fallback voice | `GET api.authkey.io/request` (`sms`, `sender`, `pe_id`, `template_id`, `is_unicode`, `voice`, `fb1voice`) |
| Send SMS Using Template | Saved SMS template with variables | `GET api.authkey.io/request` (`sid` + variables) |
| Send WhatsApp Template Message | Approved WhatsApp template, text or media header | `POST console.authkey.io/restapi/requestjson.php` |
| Make Voice Call | Text-to-speech or voice template, optional fallback SMS | `GET api.authkey.io/request` (`voice` or `vid`, `fb1sms`, `sender`) |
| Send Email | Saved email template with variables | `GET api.authkey.io/request` (`email`, `mid`) |
| Send OTP | Authkey-generated OTP via an SMS template containing `{#2fa#}`; returns `LogID` | `GET api.authkey.io/request` (`sid`) |
| Verify OTP | Checks a code against a `LogID` | `GET console.authkey.io/api/2fa_verify.php` |

SMS, WhatsApp, voice, email and OTP templates are picked from a dropdown loaded from your Authkey account (`POST console.authkey.io/restapi/getAllTemplate.php` with the channel). Picking a template shows a preview and one field per `{#variable#}` in it. If no variables are detected, a manual name/value box appears instead.

Manual variables are entered as name/value pairs, using the variable name without the `{# #}` brackets. The names `authkey`, `mobile`, `country_code` and `email` are reserved and ignored so a variable can never replace the key or recipient.

## Sample flows

**OTP request.** Catch Webhook (body: `country_code`, `mobile`) → Authkey **Send OTP** (map the two fields, pick the OTP template SID) → Store **Put** with key `otp_{{mobile}}` and value `{{step_2.LogID}}` → Webhook **Return Response** `{ "sent": true }`.

**OTP check.** Catch Webhook (body: `mobile`, `otp`) → Store **Get** key `otp_{{mobile}}` → Authkey **Verify OTP** (LogID from the Store step, OTP from the webhook, channel SMS) → Router: branch 1 when `{{step_3.message}}` equals `Valid OTP` returns `{ "verified": true }`; otherwise returns `{ "verified": false }`.

## Development

```bash
npx turbo run build --filter=@activepieces/piece-authkey
npx turbo run lint --filter=@activepieces/piece-authkey
cd packages/pieces/community/authkey && npx vitest run
```
