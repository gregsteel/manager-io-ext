# manager-io-ext

## Architecture

Scheduled Claude Cowork tasks drive the accounting stack:
- `docker-manager.io` is a dockerised deployment of Manager.io server
- `manager-mcp` is an MCP server that wraps Manager.io and performs supporting functions such as polling for bank transactions.  It is forked from [flumpiey/manager-mcp](https://github.com/flumpiey/manager-mcp)
- `receipts-submission` provides a simple app for capturing receipts via mobile, wrapped with an MCP server that allows an LLM to analyse it

This project does not own TLS, public hostnames, or nginx. This stack publishes plain HTTP ports on the host reachable via `host.docker.internal`.

## Setup

[compose.yaml](compose.yaml) runs one deployment from prebuilt images, and
Portainer runs one stack per organisation. Every setting is a stack variable,
listed in [stack.env.example](stack.env.example). Data lives in bind mounts
under `DATA_ROOT`:

```
data/manager/                 # Manager books, attachments and users
data/receipts/                # receipts database and images
manager/                      # bank-feed config
manager-mcp-oauth/            # MCP sign-in state
```

See [DEPLOYMENT.md](DEPLOYMENT.md) for setting up and updating the stacks.

### The Manager `mcp` user (for attachment uploads and bank-feed sync)

`manager-mcp`'s `attach_receipt_to_purchase_invoice` tool (see
`../manager-mcp/src/manager_mcp/attachments_api.py`) attaches receipts by
calling two of Manager's own *undocumented* internal action endpoints
directly — there's no documented `/api2` endpoint for this. Those endpoints
are part of Manager's web UI/action layer, not `/api2`, and **`MANAGER_API_KEY`
does not authenticate them** — that key only covers `/api2`. The hourly
bank-feed sync is the same: every bank-feed provider (see
`manager-mcp/src/manager_mcp/bank_feed_providers/`, pluggable — Aussie Bank
Feeds/Basiq ships built in) wants HTTP Basic Auth, not `X-API-KEY` and not
the old `/api/…` namespace (that one 401s before routing). Manager
accepts Basic Auth using a real Manager user account as an alternative to a
browser session cookie, so a dedicated user is needed. Once the mcp user and
`MANAGER_MCP_TRANSPORT=http` are both set up, `/setup/bank-feeds` (gated by
the same Google login used for remote MCP access) walks through configuring
a provider — it reads what it can from Manager and only asks for what it
can't (e.g. the Aussie Bank Feeds login); see `manager-mcp/README.md`'s
"Bank-feed providers" section.

1. In Manager, create a dedicated user for this — name it `mcp` (or similar)
   so it's obviously not a human. **Role: "Restricted user"**, not
   Administrator — this credential lives in a plaintext env file, so keep its
   blast radius small.
2. Restricted-user role alone grants nothing — Manager has a *separate*
   permissions step. Go to **Settings → User Permissions**, edit the new
   user, and explicitly check:

   - **Purchase Invoices** with **View, Create, Update** (attachment uploads)
   - **Payments**, **Receipts**, **Expense Claims** and **Debit Notes** with
     **View, Create, Update** (`attach_file_to_record`; with less, images fail)
   - **Settings** with **View**, then **Expense Claim Payers** (listed under
     Settings) with **View** (`list_expense_claim_payers`)
   - **Bank and Cash Accounts** with **View** (hourly "Check for New
     Transactions" / bank-feed sync). If the sync authenticates but Manager
     still refuses the action, add **Create, Update** on that same tab —
     View-only is the starting grant.

   Skipping this step doesn't fail auth — Basic Auth still succeeds — it
   fails *authorization*: attach attempts get Manager's own "You are not
   authorised to access this part of the system" page instead of the edit
   form, which looks identical to a login failure in `manager-mcp`'s logs
   until you actually read the response body. Grant only what the tools
   need — nothing else.
3. Add the credentials as stack variables:
   ```
   MANAGER_UI_USERNAME=mcp
   MANAGER_UI_PASSWORD=<the password you set in step 1>
   ```
   Both are optional at the code level — if unset, attachment uploads simply
   fail (no regression to anything else) rather than the server refusing to
   start.

If attachments start failing again after a Manager upgrade or a permissions
change, `docker compose logs manager-mcp | grep attach_.*_via_api` shows the
actual request/response (status, redirect `Location`, and — on an
unexpected 200 — the full response body) for both endpoints; don't guess
from the exception text alone, log what Manager actually sent back.

## What's implemented vs. still open

Implemented here:
- `compose.yaml` for the stack, using images built by GitHub Actions, with
  `manager-mcp` and `receipts` built from their sibling packages (no vendoring — see spec §2), and `manager` built
  from a fork (`https://github.com/gregsteel/docker-manager.io`, branch
  `update-manager`) via the `docker-manager.io` submodule — not pulled from
  `chrborg/manager.io:latest`, whose published download URL was stale.
- `manager-mcp`'s Streamable HTTP + Google OAuth transport (see that repo's
  `http_auth.py` and README) is wired in via `MANAGER_MCP_TRANSPORT=http`.
- Hourly bank-feed sync: `MANAGER_MCP_BANK_FEED_SYNC_INTERVAL_SECONDS=3600`
  in `compose.yaml` so `manager-mcp` runs whichever bank-feed provider is
  configured (Aussie Bank Feeds/Basiq ships built in — see
  `manager-mcp/README.md`'s "Bank-feed providers" section) as the mcp
  user, without a UI click. Unset or `0` disables it.

Still open (needs the real server / real credentials / a running `home-gateway`
to actually exercise, per spec §12):
- Confirming the manager image's internal `/data` layout (`Businesses/`,
  `Blobs/`) by actually starting an empty container and inspecting it — do not
  assume it mirrors the Desktop layout (spec §6). Still unverified after the
  fork, since the fork only changes the Manager download URL, not the layout.
- The actual data migration (spec §6).
- Backups and restore testing (spec §9) — no backup job exists yet.
- `home-gateway`'s `oauth2-proxy` in front of the Manager UI route (spec §10) —
  being built in a separate session against the same spec.
- Creating the separate Google OAuth clients in Google Cloud Console — only a
  human can do this step: Manager UI, manager-mcp and receipts.
