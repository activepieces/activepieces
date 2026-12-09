# Activepieces Floo Piece

Floo runs production web apps built with an agent: hosting, Postgres, auth, scheduled jobs, and storage. This piece wraps the tools of Floo's remote MCP server (`https://api.getfloo.com/mcp`) as Activepieces actions, authenticated with a Floo API key (the `FLOO_KEY` value).

## Included actions

- List Orgs
- List Apps
- Create App
- Plan Deploy
- List Deploys
- Get Logs
- Set Environment Variable
- Custom API Call

## Building

Run `turbo run build --filter=@activepieces/piece-floo` to build the library.
