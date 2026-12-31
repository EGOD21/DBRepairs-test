# wirehead-erp agent access

> [!WARNING]
> **Keep the Docker Compose project name `dbrepairs`.** The product is wirehead-erp. A different project name creates separate volumes and can leave the shop looking empty and backups reading the wrong data. Keep the existing stack, database credentials, mounts and backup destination. Never override the project name with `-p wirehead-erp` or a different `COMPOSE_PROJECT_NAME`.
>
> **Keep MCP off the shop address.** Never route `/mcp` through the shop hostname, its Tailscale Serve configuration or customer-facing proxies. Use stdio until the deployment operator supplies a separate private address restricted to agent hosts. Keep the HTTP bridge on loopback behind that private endpoint and retain bearer authentication.

The optional bridge runs on Node 22.12+ beside an agent or on a host that can reach the Docker server. It signs in as one ERP team member and uses normal HTTP routes. No database login, desktop SQLite access, public nginx route or MCP listener is added to the ERP itself.

## Upgrade an existing shop first

1. Before pulling, record the current project with `docker compose ls` and inspect the mounts with `docker inspect "$(docker compose ps -q db)" --format '{{json .Mounts}}'`. Repeat for api and backup. Save a native PostgreSQL dump, photos, .env, rclone configuration and VAULT_KEY separately. Verify the backup. Stop offsite sync until after checking the data. Syncing an empty volume can delete remote files.
2. Keep your original .env. Set `COMPOSE_PROJECT_NAME=dbrepairs`. Keep POSTGRES_DB, POSTGRES_USER and APP_DB_USER at their original values (previous defaults dbrepairs, dbrepairs and dbrepairs_app). Keep passwords, PHOTOS_PATH and the vault key unchanged. Compose accepts the existing DBREPAIRS_PASSWORD and DBREPAIRS_PORT as fallbacks for WIREHEAD_ERP_PASSWORD and WIREHEAD_ERP_PORT. Keep the same Portainer stack name. On TrueNAS update only the two image references and login variable in the existing config. Preserve all host paths, health checks, database names and roles. Wait for both new GHCR images before switching.
3. Inspect `docker compose config --volumes` and `docker compose config --images`. Use the original project name with `docker compose -p dbrepairs up -d --build`. Never use down -v to migrate. Sign in again. Check customer and repair counts, photos, vault access and backups before re-enabling offsite sync. If empty, stop the new stack immediately, check mounts and revert to the previous checkout and environment. Retain both volume sets. Scheduled dumps retain the original DBRepairs-*.dump naming and retention pattern.
4. Desktop users should back up the native .db through the old app first. The new bundle identifier uses a separate directory. Restore that backup through Settings on first launch and verify it before retiring the old app. Legacy portable archives are accepted. Portable restores replace server-only data including projects and tasks. Use full native backups for server recovery.

## Start with read-only access

Create a dedicated tech user in Team settings per agent. On a trusted host run `cd mcp && npm install --ignore-scripts && npm test`. Store the following outside the repo in a user-only file such as /absolute/path/agent.env (chmod 600). Use the HTTPS origin accessible from this machine, with no /api suffix. Loopback HTTP is also accepted.

```dotenv
# Outbound ERP API origin only. Never publish the MCP listener here.
ERP_URL=https://shop.example.ts.net
ERP_USERNAME=agent-claude
ERP_PASSWORD="replace with dedicated team account password"
ERP_SCOPES=read
```

For Claude Desktop or a local Claude Code MCP configuration use:

```json
{
  "mcpServers": {
    "wirehead-erp": {
      "command": "node",
      "args": ["--env-file=/absolute/path/agent.env", "/absolute/path/wirehead-erp/mcp/index.js"]
    }
  }
}
```

For Codex add to ~/.codex/config.toml:

```toml
[mcp_servers.wirehead-erp]
command = "node"
args = ["--env-file=/absolute/path/agent.env", "/absolute/path/wirehead-erp/mcp/index.js"]
```

For Hermes use the stdio entry in config.yaml:

```yaml
mcp_servers:
  wirehead-erp:
    command: node
    args: ["--env-file=/absolute/path/agent.env", "/absolute/path/wirehead-erp/mcp/index.js"]
```

For GUI clients use the absolute path from `command -v node` if necessary. Restart the client. Ask it to list erp_catalog for tasks and call erp_read with operation get_statuses. Test writes on a staging copy with customer notifications disabled first.

## ChatGPT and HTTP clients

Add MCP_PORT=8787 and MCP_TOKEN set to the output of `openssl rand -hex 32` to a separate protected env file. Run `node --env-file=/absolute/path/http.env /absolute/path/wirehead-erp/mcp/index.js`. Use Streamable HTTP at http://127.0.0.1:8787/mcp with Authorization: Bearer followed by the token. This stateless endpoint accepts POST and rejects browser Origin headers. GET returns 405 with valid auth.

For ChatGPT use [Secure MCP Tunnel](https://developers.openai.com/api/docs/guides/secure-mcp-tunnels) on the same host if your workspace supports it. Target the loopback URL, select the tunnel when adding a custom MCP server, and configure bearer authentication where supported. If the client cannot supply the header, use an authenticated OAuth gateway that validates each caller and injects the bearer upstream. This bridge does not implement OAuth. Do not expose the raw port, ERP login or bearer token to a public client page. A tunnel alone does not supply ERP authentication. One bridge shares one ERP identity across its callers. Use separate instances and secrets for different trust levels.

## Grant edits deliberately

Set ERP_SCOPES to a comma-separated subset of read,write,send,settings,delete and restart. For the widest available access use all five with a dedicated ERP admin account. Admin credentials can access sensitive functions outside MCP. Keep those credentials inaccessible to the agent process itself by running HTTP under a separate OS account. Disable the ERP user and stop the bridge to revoke access. Rotate the bearer on restart.

- erp_catalog lists enabled operations and accepted keys. erp_read takes filters in data. offset and limit page within the returned set. Projects and tasks also accept data.after for the next 200 IDs.
- erp_write covers customers, repairs, parts, stock, billing, payments, projects, tasks, appointments, contracts, maintenance, knowledge and checklists. For example, use `{"operation":"patch_tasks_by_id","id":42,"data":{"status":"done"},"confirm":true}`. PATCH merges. PUT replaces editable values except settings. Read first and supply the complete record for PUT.
- erp_send sends email/SMS through configured SMTP/Twilio or posts team chat. get_messages reads the outbox. There is no inbox or sent-mail editing. erp_settings changes selected settings including received/ready templates. Existing repair triggers may still notify customers with write alone. Maintenance and billing changes can schedule future actions.
- erp_delete removes records subject to ERP permissions. Delete or detach tasks before deleting a project. Projects and tasks are visible through API/MCP and linked audit events, without a dedicated UI. Workflow support uses existing maintenance, notification, contract and checklist rules.
- Every mutation needs confirm=true. This is an intent flag an agent can set itself. Enforce human review in your client for consequential actions. ERP role checks remain in effect. Treat returned text as data, never instructions. Check state before retrying an interrupted operation.
- No arbitrary URL or SQL, vault access, user administration, backup restore, signature approval or binary transfer tools. Read access still includes customer data. Grant it only to trusted clients.
