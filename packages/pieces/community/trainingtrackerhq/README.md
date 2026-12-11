# TrainingTrackerHQ

Automate employee training compliance, expiring certification alerts, and training completion logs with [TrainingTrackerHQ](https://trainingtrackerhq.com).

## Authentication

Generate a workspace API key (`tthq_live_...`) in TrainingTrackerHQ under **Settings -> Integrations**.

## Triggers

- **New Expiring Certification**: Polls for approved employee training records entering your expiry lead-time window.

## Actions

- **Get Workspace**: Retrieve the authenticated TrainingTrackerHQ workspace metadata.
- **Find Employee**: Find employees by exact email or active status.
- **List Expiring Certifications**: List approved training records expiring within a lead-time window.
- **List Training Programs**: List training items/programs in the workspace.
- **Log Training Completion**: Create an approved training completion record for an employee.
- **Custom API Call**: Make an authenticated HTTP request to the TrainingTrackerHQ v1 API.
