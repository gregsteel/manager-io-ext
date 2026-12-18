# Deployment

Two independent stacks from one [compose.yaml](compose.yaml), run by Portainer:

| | `lilith-accounting` | `nevhgc-accounting` |
|---|---|---|
| `DATA_ROOT` | `/home/greg/workspace/lilith/manager-io-ext` | `/home/greg/accounting/nevhgc` |
| `MANAGER_PORT` | 55667 | 55677 |
| `MANAGER_MCP_PORT` | 55668 | 55678 |
| `RECEIPTS_PORT` | 55666 | 55676 |
| Hostnames | existing | three new ones |
| Google OAuth clients | existing | new |
| `RECEIPTS_SESSION_SECRET`, API token, `mcp` password | existing | new |

The other variables are listed in [stack.env.example](stack.env.example).
Existing values for Lilith are in `secrets/manager-mcp.env` and
`secrets/receipts.env` on the server, where the receipts names have no
`RECEIPTS_` prefix. Portainer stack variables are readable by
anyone who can edit the stack or inspect the containers.

## Before you start

- NEVHGC starts with a new, empty Manager, so there is no data to move. Other
  businesses in the existing Manager stay in the Lilith deployment.
- Merge to `main` and check that the `deploy` workflow builds all
  three images. New GHCR
  packages are normally private: make the three packages public, or add GHCR
  credentials under Registries in Portainer.

## 1. Lilith

Lilith's `data/`, `manager/` and `manager-mcp-oauth/` were copied from the
hand-run checkout (`/home/greg/workspace/manager-io-ext`) to its `DATA_ROOT`.

Rollback: stop the Portainer stack, then in the old checkout run
`git checkout 08f7fd6 && ./deploy.sh`. It uses the old copy of the data, so
anything recorded since the copy would be missing.

## 2. Create NEVHGC

1. Create the folders. Receipts runs as uid 1001.

       mkdir -p /home/greg/accounting/nevhgc/data/{manager,receipts}
       mkdir -p /home/greg/accounting/nevhgc/{manager,manager-mcp-oauth}
       sudo chown 1001:1001 /home/greg/accounting/nevhgc/data/receipts

2. Create the three hostnames in home-gateway, pointing at ports 55677, 55678
   and 55676. Create new Google OAuth clients with the matching redirect URIs.
3. Deploy the `nevhgc-accounting` stack. The API token doesn't exist yet, so set
   `MANAGER_API_KEY=pending`.
4. In the new Manager, set the administrator password, create the NEVHGC business,
   and create the users, including `mcp` with the permissions described in the
   [README](README.md).
5. Create an access token in the NEVHGC business, set it as `MANAGER_API_KEY`
   and redeploy the stack.
6. Set up bank feeds at `/setup/bank-feeds` on the NEVHGC MCP hostname.
7. Add the NEVHGC MCP server as its own connector in Claude.

## Updating

A push to `main` runs the `deploy` workflow: it publishes the three images,
then calls each stack's Portainer webhook. If any image fails to build, neither
stack is redeployed.

Set this up once per stack:

1. In the stack's GitOps settings, turn on automatic updates with the **webhook**
   mechanism (not polling, which could redeploy before the images exist), and
   turn on **Re-pull image**.
2. Copy the webhook URL, using Portainer's public hostname, into a
   GitHub Actions secret on this repository: `PORTAINER_WEBHOOK_URL_LILITH` or
   `PORTAINER_WEBHOOK_URL_NEVHGC`.

A stack whose secret is missing is skipped with a warning. To pin a stack to one
version, set its `IMAGE_TAG` to a commit SHA.
