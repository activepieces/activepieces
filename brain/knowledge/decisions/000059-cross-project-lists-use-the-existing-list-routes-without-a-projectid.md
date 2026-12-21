---
status: accepted
title: Cross-project lists use the existing list routes without a projectId
---

# Cross-project lists use the existing list routes without a projectId

## Decision
`GET /v1/flows` and `GET /v1/tables` take an optional `projectId`. A signed-in person who leaves it out gets items from every project `projectAccess.listReadableIds` allows for READ_FLOW / READ_TABLE. An API key must still send `projectId`, and with it the existing per-project check runs as before. An embedded user is refused the cross-project branch too, because their `project_member` rows span every tenant they ever signed into. Both routes declare this with `securityAccess.projectOrAllReadable`.

## Context
The Workflows and Tables pages (ENG-1661) list everything a person can read across projects. The list services already took an array of project ids; only the routes were single-project.

## Why
One list endpoint per resource is simpler for callers than a parallel `/all-projects` route, which was the first version built and the main rejected alternative. Keeping `projectId` required for API keys means no integration changes behaviour, and the platform-wide listing stays tied to a person's own project access. Fanning out one request per project from the browser was rejected because it does not scale to platforms with many projects.

## Consequences
Both routes now branch on whether `projectId` is present, so a change to either route must keep both branches and their tests (`cross-project-lists` in the CE and EE API suites). Without `projectId` the flow list returns summarized versions, so callers that copy a flow re-fetch it by id. A new cross-project list should follow the same shape.
