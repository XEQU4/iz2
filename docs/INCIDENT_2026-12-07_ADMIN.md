# Incident: Django admin reachable with a default password (6–7 December 2026)

Status: closed on 8 December 2026. Times are UTC; the server logs use Asia/Qyzylorda
(UTC+5). This record leaves out passwords, the private admin path and network addresses.

## Summary

The local development server ran on all network interfaces (`0.0.0.0:8000`) while the
laptop was on a shared network that was not the owner's home network. The Django admin was at
the default `/admin/` path, accepted any client address, and had a superuser named `admin`
with a default password (the password was the same as the username). A person on the
same network reported they could reach the admin. Saved records were also readable
through the API without signing in until 7 December 05:20.

## What was open

| Exposure | Until |
| --- | --- |
| Admin at `/admin/` with the default superuser password, from any address | 7 Dec 04:26 (rename and new password); `/admin/` returns 404 from 05:27 |
| Anonymous API reads of saved records (public projections: no IIN, raw observations or model estimates) | 7 Dec 05:20 (commit 88a12bb) |
| Sign-in and registration pages on the shared network | 8 Dec (the launcher binds 0.0.0.0 only on the recorded home network) |

The superuser was created on 23 June 2026. The default password was confirmed against
the account's password hash in the backup taken on 6 December 15:01, before the rename.

## What happened

Successful admin sign-ins in the server logs (the logs do not record client addresses):

| Time (UTC) | Pages requested after sign-in |
| --- | --- |
| 6 Dec 10:22 | dashboard, user list |
| 7 Dec 03:15 | dashboard |
| 7 Dec 04:19 | dashboard |
| 7 Dec 04:23 | dashboard (the owner) |

The owner made the 04:23 sign-in. The other three cannot be attributed. The assistant's
command history for this work has no admin sign-in against the running server; its
admin tests use isolated test databases.

- `django_admin_log` has no entries at all, so nobody added, changed or deleted a record
  through the admin.
- The user list shows usernames, email addresses and staff flags, not passwords.
- A superuser session could have opened any admin page, including people, identifiers and
  raw source observations. The logs show only the pages listed above.
- Three ordinary accounts (ids 7, 8 and 9, `example.com` addresses, not staff) were
  registered from non-browser clients between 03:40 and 04:30 on 7 December. They
  were disabled on 8 December and kept for the record.

## What changed

7 December:

- The superuser was renamed and got a random password. Its sessions were ended.
- The admin moved to a private path set in `.env` (`DJANGO_ADMIN_PATH`) and answers only
  loopback addresses (`ADMIN_ALLOWED_CIDRS`). Other addresses and `/admin/` get 404, also
  in local mode and for staff sessions from elsewhere.
- Saved records need a signed-in account (88a12bb). Login and registration no longer
  reveal which accounts exist.

8 December (fa84c77, a0790b1):

- The superuser password was rotated again, and every session of every user was deleted.
- `createsuperuser` can no longer bypass Django's password validators. The other password
  paths (registration, reset, profile, `changepassword`) already validate.
- `scripts/iz2.ps1 -Lan` and `scripts/lab.ps1` bind to all interfaces only on the network
  recorded with `-TrustHomeNetwork` (gateway address and router MAC). On any other
  network they bind to `127.0.0.1`.
- Accounts 7, 8 and 9 were set inactive.
- Tests in `apps/api/test_admin_access.py` cover the admin address and path rules and the
  validator enforcement.

## Remaining limits

- The development server's request log has no client addresses, so the sign-ins before
  7 December 04:23 cannot be traced to a device.
- Anything read during the exposure cannot be recalled. The data seen through the admin
  may have included personal source records.
