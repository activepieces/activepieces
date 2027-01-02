const base = { workspaceId: 'ws_1a2b3c', actorId: 'm3', actorName: 'Chen Wei' };

const checkSheet = {
  createdAt: '2026-12-13T09:05:00.000Z',
  ...base,
  sopId: 'd1',
  sopTitle: 'Fryer clean down',
  runId: 'r1',
  id: 'r1',
  title: 'Fryer clean down',
  version: '2.1',
  jobRef: 'FRY-2',
  personId: 'm3',
  personName: 'Chen Wei',
  site: 'Harbour St',
  minutes: 22,
  completedAt: '2026-12-13T09:05:00.000Z',
  result: 'fail',
  failedItems: 'Valve closed, no drips',
  status: 'submitted',
  reviewedBy: null,
  reviewedAt: null,
};

const correctiveAction = {
  createdAt: '2026-12-14T02:10:00.000Z',
  ...base,
  actionId: 'i7',
  id: 'i7',
  number: 7,
  title: 'Fryer thermostat reads 20 degrees high',
  detail: 'Checked twice with a probe.',
  severity: 'high',
  status: 'open',
  overdue: false,
  sopId: 'd1',
  sopTitle: 'Fryer clean down',
  site: 'Harbour St',
  raisedById: 'm3',
  raisedByName: 'Chen Wei',
  ownerId: 'm1',
  ownerName: 'Aroha Ngata',
  dueAt: '2026-12-15T02:10:00.000Z',
  closedAt: null,
  closeNote: null,
  assetName: 'Fryer 2',
};

const licence = {
  createdAt: '2026-12-13T08:00:00.000Z',
  ...base,
  actorId: 'system',
  actorName: null,
  certificateId: 'c1',
  personId: 'm3',
  personName: 'Chen Wei',
  name: 'Forklift licence',
  expiresOn: '2027-01-12',
};

export const quickSopSamples = { base, checkSheet, correctiveAction, licence };
