---
id: ap-get-piece-props-no-longer-returns-the-projects-connections
title: "`ap_get_piece_props` no longer returns the project's connections"
added: '2026-11-29'
impact: feature-removed
affects:
  editions: [ce, ee]
  installMethods: [compose, helm, kubernetes, ecs, other]
---

External MCP clients connected to a project's MCP server no longer get the project's connection list from `ap_get_piece_props` (`authHint.connections` is removed).

#### What you need to do

If an MCP client or prompt reads connections from `ap_get_piece_props`, call `ap_list_connections` instead, or let the user pick one in the connection picker.
