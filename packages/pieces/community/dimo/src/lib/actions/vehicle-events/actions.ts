import { ActionContext, createAction, CustomAuthProperty, MarkdownVariant, Property } from "@activepieces/pieces-framework";
import { AuthenticationType, httpClient } from "@activepieces/pieces-common";
import { VEHICLE_EVENTS_OPERATIONS } from "./constant";
import { VehicleEventsParams, VehicleEventsBodyType } from "./type";
import { dimoAuth } from '../../auth';
import { DimoClient, vehicleEventTriggerToText } from "../../common/helpers";
import { coolDownPeriodInput, endpointVerificationTokenInput, operatorStaticDropdown, vehicleTokenIdInput, webhookIdInput } from '../../common/props';
import { dimoWebhooks } from '../../common/webhooks';
import { TriggerField } from '../../common/constants';

async function sendVehicleEventsRequest({ ctx, opKey }: { ctx: ActionContext<CustomAuthProperty<any>>, opKey: keyof typeof VEHICLE_EVENTS_OPERATIONS }) {
  const op = VEHICLE_EVENTS_OPERATIONS[opKey];
  const { webhookId, tokenId, data, operator, triggerNumber, triggerExpression, coolDownPeriod, targetURL, status, verificationToken, description, displayName } = ctx.propsValue;
  const { clientId, apiKey, redirectUri } = ctx.auth.props;
  const dimo = new DimoClient({ clientId, apiKey, redirectUri });

  const developerJwt = await dimo.getDeveloperJwt();

  if (op.requiredFields) {
    for (const field of op.requiredFields) {
      if (ctx.propsValue[field] === undefined || ctx.propsValue[field] === null || ctx.propsValue[field] === "") {
        throw new Error(`${field} is required for this operation.`);
      }
    }
  }

  const params: VehicleEventsParams = { webhookId, tokenId };
  const url = op.url(params);
  const method = op.method;

  let body: unknown = undefined;
  switch (op.bodyType) {
    case VehicleEventsBodyType.WebhookDefinition: {
        body = {
          service: 'signals',
          metricName: dimoWebhooks.signalMetricName({ field: data }),
          condition: vehicleEventTriggerToText(data, operator, triggerNumber, triggerExpression),
          coolDownPeriod,
          ...(displayName ? { displayName } : {}),
          ...(description ? { description } : {}),
          targetURL,
          status,
          verificationToken,
        }
      break;
    }
    case VehicleEventsBodyType.None:
    default:
      body = undefined;
  }
  const response = await httpClient.sendRequest({
    method,
    url,
    ...(body ? { body } : {}),
    authentication: {
      type: AuthenticationType.BEARER_TOKEN,
      token: developerJwt,
    },
  });

  if(response.status > 299)
  {
    throw new Error(`Error calling Vehicle Events API: ${response.body?.message || response.status}`);
  }

  return response.body;
}

const listWebhooksAction = createAction({
  auth: dimoAuth,
  name: "vehicle-events-list-webhooks-action",
  classification: 'SEARCH',
  displayName: "List Webhooks",
  description: "Get every webhook on your developer license.",
  audience: 'both',
  aiMetadata: { description: 'List all DIMO Vehicle Events webhooks configured under the developer account. Read-only and idempotent; pick this to discover existing webhook IDs and their configuration before creating, updating, subscribing, or deleting.', idempotent: true },
  props: {},
  async run(ctx) {
    return sendVehicleEventsRequest({ ctx, opKey: "listWebhooks" });
  },
});

const upsertWebhookNumericAction = createAction({
  auth: dimoAuth,
  name: "vehicle-events-upsert-webhook-numeric-action",
  classification: 'WRITE',
  displayName: "Create or Update Webhook (Number)",
  description: "Create or update a webhook that fires when a reading meets a limit.",
  audience: 'both',
  aiMetadata: { description: 'Create or update a Vehicle Events webhook that fires when a numeric signal (speed, fuel level, battery state of charge, tire pressure, etc.) crosses a threshold via an operator and trigger value. Supplying a Webhook ID updates that webhook (idempotent); omitting it creates a new one each call (not idempotent). Use the On/Off variant for on/off signals and the Driving Event variant for driving events like harsh braking.', idempotent: false },
  propertyGroups: [
    { key: 'webhook', display: 'section', label: 'Webhook', icon: 'tag', props: ['webhookId', 'updateNote'] },
    { key: 'condition', display: 'section', label: 'Condition', icon: 'filter', props: ['data', 'operator', 'triggerNumber', 'coolDownPeriod'] },
    { key: 'delivery', display: 'section', label: 'Delivery', icon: 'send', props: ['targetURL', 'status', 'verificationToken'] },
  ],
  props: {
    webhookId: Property.ShortText({
      displayName: 'Webhook ID',
      description: 'Leave empty to create a new webhook.',
      required: false,
    }),
    updateNote: Property.MarkDown({
      value: 'An update keeps the signal the webhook was created with. To watch another signal, create a new webhook.',
      variant: MarkdownVariant.WARNING,
    }),
    data: Property.StaticDropdown({
      displayName: 'Signal',
      required: true,
      options: {
        options: [
          { label: 'Speed', value: TriggerField.Speed },
          { label: 'Odometer', value: TriggerField.PowertrainTransmissionTravelledDistance },
          { label: 'Fuel Level (%)', value: TriggerField.PowertrainFuelSystemRelativeLevel },
          { label: 'Fuel Level (Liters)', value: TriggerField.PowertrainFuelSystemAbsoluteLevel },
          { label: 'Battery Power', value: TriggerField.PowertrainTractionBatteryCurrentPower },
          { label: 'Battery Charge Level', value: TriggerField.PowertrainTractionBatteryStateOfChargeCurrent },
          { label: 'Tire Pressure (Front Left)', value: TriggerField.ChassisAxleRow1WheelLeftTirePressure },
          { label: 'Tire Pressure (Front Right)', value: TriggerField.ChassisAxleRow1WheelRightTirePressure },
          { label: 'Tire Pressure (Rear Left)', value: TriggerField.ChassisAxleRow2WheelLeftTirePressure },
          { label: 'Tire Pressure (Rear Right)', value: TriggerField.ChassisAxleRow2WheelRightTirePressure },
        ],
      },
    }),
    operator: operatorStaticDropdown,
    triggerNumber: Property.Number({
      displayName: 'Value',
      description: 'In km, km/h, liters, percent, watts or kPa.',
      required: true,
      width: 'half',
    }),
    coolDownPeriod: coolDownPeriodInput,
    targetURL: Property.ShortText({
      displayName: 'Target URL',
      description: 'Public HTTPS address that receives the events.',
      placeholder: 'https://example.com/webhook',
      required: true,
    }),
    status: Property.StaticDropdown({
      displayName: 'Status',
      required: true,
      defaultValue: 'enabled',
      display: 'cards',
      options: {
        options: [
          { label: 'Enabled', value: 'enabled' },
          { label: 'Disabled', value: 'disabled' },
        ],
      },
    }),
    verificationToken: endpointVerificationTokenInput,
    displayName: Property.ShortText({
      displayName: 'Display Name',
      description: 'Must be unique. If empty, a new webhook uses its ID.',
      required: false,
      advanced: true,
    }),
    description: Property.ShortText({
      displayName: 'Description',
      description: 'A note for your own reference.',
      required: false,
      advanced: true,
    }),
  },
  async run(ctx) {
    const { webhookId } = ctx.propsValue;
    const opKey = webhookId ? "updateWebhook" : "createWebhook";
    return sendVehicleEventsRequest({ ctx, opKey });
  },
});

const upsertWebhookBooleanAction = createAction({
  auth: dimoAuth,
  name: "vehicle-events-upsert-webhook-boolean-action",
  classification: 'WRITE',
  displayName: "Create or Update Webhook (On/Off)",
  description: "Create or update a webhook for battery charging or ignition.",
  audience: 'both',
  aiMetadata: { description: 'Create or update a Vehicle Events webhook that fires on a boolean signal state (battery charging on/off, ignition on/off). Supplying a Webhook ID updates that webhook (idempotent); omitting it creates a new one each call (not idempotent). Use the Number variant for threshold signals and the Driving Event variant for driving events.', idempotent: false },
  propertyGroups: [
    { key: 'webhook', display: 'section', label: 'Webhook', icon: 'tag', props: ['webhookId', 'updateNote'] },
    { key: 'condition', display: 'section', label: 'Condition', icon: 'filter', props: ['data', 'operator', 'triggerExpression', 'coolDownPeriod'] },
    { key: 'delivery', display: 'section', label: 'Delivery', icon: 'send', props: ['targetURL', 'status', 'verificationToken'] },
  ],
  props: {
    webhookId: Property.ShortText({
      displayName: 'Webhook ID',
      description: 'Leave empty to create a new webhook.',
      required: false,
    }),
    updateNote: Property.MarkDown({
      value: 'An update keeps the signal the webhook was created with. To watch another signal, create a new webhook.',
      variant: MarkdownVariant.WARNING,
    }),
    data: Property.StaticDropdown({
      displayName: 'Signal',
      required: true,
      display: 'cards',
      options: {
        options: [
          { label: 'Battery charging', value: TriggerField.PowertrainTractionBatteryChargingIsCharging },
          { label: 'Ignition', value: TriggerField.IsIgnitionOn },
        ],
      },
    }),
    operator: Property.StaticDropdown({
      displayName: 'Comparison',
      required: true,
      defaultValue: 'equal',
      options: {
        options: [
          { label: 'Is', value: 'equal' },
        ],
      },
    }),
    triggerExpression: Property.Checkbox({
      displayName: 'Signal Is On',
      description: 'On means charging, or ignition on.',
      required: true,
    }),
    coolDownPeriod: coolDownPeriodInput,
    targetURL: Property.ShortText({
      displayName: 'Target URL',
      description: 'Public HTTPS address that receives the events.',
      placeholder: 'https://example.com/webhook',
      required: true,
    }),
    status: Property.StaticDropdown({
      displayName: 'Status',
      required: true,
      defaultValue: 'enabled',
      display: 'cards',
      options: {
        options: [
          { label: 'Enabled', value: 'enabled' },
          { label: 'Disabled', value: 'disabled' },
        ],
      },
    }),
    verificationToken: endpointVerificationTokenInput,
    displayName: Property.ShortText({
      displayName: 'Display Name',
      description: 'Must be unique. If empty, a new webhook uses its ID.',
      required: false,
      advanced: true,
    }),
    description: Property.ShortText({
      displayName: 'Description',
      description: 'A note for your own reference.',
      required: false,
      advanced: true,
    }),
  },
  async run(ctx) {
    const { webhookId } = ctx.propsValue;
    const opKey = webhookId ? "updateWebhook" : "createWebhook";
    return sendVehicleEventsRequest({ ctx, opKey });
  },
});

const upsertWebhookEventAction = createAction({
  auth: dimoAuth,
  name: "vehicle-events-upsert-webhook-event-action",
  classification: 'WRITE',
  displayName: "Create or Update Webhook (Driving Event)",
  description: "Create or update a webhook for harsh driving events.",
  audience: 'both',
  aiMetadata: { description: 'Create or update a Vehicle Events webhook that fires on discrete driving events (extreme/harsh braking, harsh acceleration, harsh cornering). Supplying a Webhook ID updates that webhook (idempotent); omitting it creates a new one each call (not idempotent). Use the Number or On/Off variants instead when monitoring signal values rather than driving events.', idempotent: false },
  propertyGroups: [
    { key: 'webhook', display: 'section', label: 'Webhook', icon: 'tag', props: ['webhookId', 'updateNote'] },
    { key: 'condition', display: 'section', label: 'Condition', icon: 'filter', props: ['eventType', 'coolDownPeriod'] },
    { key: 'delivery', display: 'section', label: 'Delivery', icon: 'send', props: ['targetURL', 'status', 'verificationToken'] },
  ],
  props: {
    webhookId: Property.ShortText({
      displayName: 'Webhook ID',
      description: 'Leave empty to create a new webhook.',
      required: false,
    }),
    updateNote: Property.MarkDown({
      value: 'An update keeps the event the webhook was created with. To watch another event, create a new webhook.',
      variant: MarkdownVariant.WARNING,
    }),
    eventType: Property.StaticDropdown({
      displayName: 'Driving Event',
      required: true,
      display: 'cards',
      options: {
        options: [
          { label: 'Extreme Braking', value: 'ExtremeBraking' },
          { label: 'Harsh Acceleration', value: 'HarshAcceleration' },
          { label: 'Harsh Braking', value: 'HarshBraking' },
          { label: 'Harsh Cornering', value: 'HarshCornering' },
        ],
      },
    }),
    coolDownPeriod: coolDownPeriodInput,
    targetURL: Property.ShortText({
      displayName: 'Target URL',
      description: 'Public HTTPS address that receives the events.',
      placeholder: 'https://example.com/webhook',
      required: true,
    }),
    status: Property.StaticDropdown({
      displayName: 'Status',
      required: true,
      defaultValue: 'enabled',
      display: 'cards',
      options: {
        options: [
          { label: 'Enabled', value: 'enabled' },
          { label: 'Disabled', value: 'disabled' },
        ],
      },
    }),
    verificationToken: endpointVerificationTokenInput,
    displayName: Property.ShortText({
      displayName: 'Display Name',
      description: 'Must be unique. If empty, a new webhook uses its ID.',
      required: false,
      advanced: true,
    }),
    description: Property.ShortText({
      displayName: 'Description',
      description: 'A note for your own reference.',
      required: false,
      advanced: true,
    }),
  },
  async run(ctx) {
    const { webhookId, eventType, coolDownPeriod, targetURL, status, verificationToken, displayName, description } = ctx.propsValue;
    const { clientId, apiKey, redirectUri } = ctx.auth.props;
    const dimo = new DimoClient({ clientId, apiKey, redirectUri });

    const developerJwt = await dimo.getDeveloperJwt();

    const op = VEHICLE_EVENTS_OPERATIONS[webhookId ? "updateWebhook" : "createWebhook"];
    const params: VehicleEventsParams = { webhookId };
    const url = op.url(params);
    const method = op.method;

    const body = {
      service: 'events',
      metricName: dimoWebhooks.eventMetricName({ eventType }),
      condition: 'true',  // Events always trigger when they occur
      coolDownPeriod,
      ...(displayName ? { displayName } : {}),
      ...(description ? { description } : {}),
      targetURL,
      status,
      verificationToken,
    };

    const response = await httpClient.sendRequest({
      method,
      url,
      body,
      authentication: {
        type: AuthenticationType.BEARER_TOKEN,
        token: developerJwt,
      },
    });

    if(response.status > 299) {
      throw new Error(`Error calling Vehicle Events API: ${response.body?.message || response.status}`);
    }

    return response.body;
  },
});

const deleteWebhookAction = createAction({
  auth: dimoAuth,
  name: "vehicle-events-delete-webhook-action",
  classification: 'DESTRUCTIVE',
  displayName: "Delete Webhook",
  description: "Delete a webhook and stop its deliveries.",
  audience: 'both',
  aiMetadata: { description: 'Permanently delete a Vehicle Events webhook by its Webhook ID, removing it and its vehicle subscriptions. Destructive and not idempotent (deleting an already-removed webhook errors); pick this to tear down a webhook rather than disabling it via the Status field on a Create or Update Webhook action.', idempotent: false },
  props: {
    webhookId: webhookIdInput,
  },
  async run(ctx) {
    return sendVehicleEventsRequest({ ctx, opKey: "deleteWebhook" });
  },
});

const listSignalsAction = createAction({
  auth: dimoAuth,
  name: "vehicle-events-list-signals-action",
  classification: 'SEARCH',
  displayName: "List Webhook Signals",
  description: "List the vehicle signals a webhook can watch.",
  audience: 'both',
  aiMetadata: { description: 'List the signal names available for use in Vehicle Events webhook conditions. Read-only and idempotent; pick this to discover valid signals before creating or updating a numeric/boolean webhook.', idempotent: true },
  props: {},
  async run(ctx) {
    return sendVehicleEventsRequest({ ctx, opKey: "listSignals" });
  },
});

const listSubscribedVehiclesAction = createAction({
  auth: dimoAuth,
  name: "vehicle-events-list-subscribed-vehicles-action",
  classification: 'SEARCH',
  displayName: "List Subscribed Vehicles",
  description: "List vehicles subscribed to a webhook.",
  audience: 'both',
  aiMetadata: { description: 'List the vehicles currently subscribed to a given webhook, taking the Webhook ID. Read-only and idempotent; pick this to see which vehicles a webhook covers, versus List Vehicle Subscriptions which goes the other direction (all webhooks a single vehicle is subscribed to).', idempotent: true },
  props: {
    webhookId: webhookIdInput,
  },
  async run(ctx) {
    return sendVehicleEventsRequest({ ctx, opKey: "listSubscribedVehicles" });
  },
});

const listVehicleSubscriptionsAction = createAction({
  auth: dimoAuth,
  name: "vehicle-events-list-vehicle-subscriptions-action",
  classification: 'SEARCH',
  displayName: "List Vehicle Subscriptions",
  description: "List all subscriptions for a vehicle.",
  audience: 'both',
  aiMetadata: { description: 'List all webhook subscriptions for a single vehicle, taking the vehicle Token ID. Read-only and idempotent; pick this to see which webhooks one vehicle is subscribed to, versus List Subscribed Vehicles which lists all vehicles on a given webhook.', idempotent: true },
  props: {
    tokenId: vehicleTokenIdInput,
  },
  async run(ctx) {
    const { tokenId } = ctx.propsValue;
    const { clientId, apiKey, redirectUri } = ctx.auth.props;
    const dimo = new DimoClient({ clientId, apiKey, redirectUri });

    const developerJwt = await dimo.getDeveloperJwt();
    const tokenDID = await dimo.getVehicleTokenDID({ tokenId });

    return await dimo.listVehicleSubscriptions({ developerJwt, tokenDID });
  },
});

const subscribeVehicleAction = createAction({
  auth: dimoAuth,
  name: "vehicle-events-subscribe-vehicle-action",
  classification: 'WRITE',
  displayName: "Subscribe Vehicle",
  description: "Subscribe a vehicle to a webhook.",
  audience: 'both',
  aiMetadata: { description: 'Subscribe one vehicle (by Token ID) to a specific webhook (by Webhook ID) so it begins firing for that vehicle. A targeted mutation; pick this for a single vehicle, versus Subscribe All Vehicles to enroll up to 100 vehicles shared with the developer license at once.', idempotent: false },
  propertyGroups: [
    { key: 'subscription', display: 'section', label: 'Subscription', icon: 'inbox', props: ['webhookId', 'tokenId'] },
  ],
  props: {
    webhookId: webhookIdInput,
    tokenId: vehicleTokenIdInput,
  },
  async run(ctx) {
    const { webhookId, tokenId } = ctx.propsValue;
    const { clientId, apiKey, redirectUri } = ctx.auth.props;
    const dimo = new DimoClient({ clientId, apiKey, redirectUri });

    const developerJwt = await dimo.getDeveloperJwt();
    const tokenDID = await dimo.getVehicleTokenDID({ tokenId });

    return await dimo.subscribeVehicle({ 
      developerJwt, 
      webhookId, 
      tokenDID 
    });
  },
});

const subscribeAllVehiclesAction = createAction({
  auth: dimoAuth,
  name: "vehicle-events-subscribe-all-vehicles-action",
  classification: 'WRITE',
  displayName: "Subscribe All Vehicles",
  description: "Subscribe up to 100 vehicles shared with your license to a webhook.",
  audience: 'both',
  aiMetadata: { description: 'Subscribe up to 100 vehicles shared with the developer license to a given webhook (by Webhook ID) in one call. A bulk mutation that affects many vehicles; pick Subscribe Vehicle instead when you only need a single vehicle enrolled.', idempotent: false },
  props: {
    webhookId: webhookIdInput,
  },
  async run(ctx) {
    return sendVehicleEventsRequest({ ctx, opKey: "subscribeAllVehicles" });
  },
});

const unsubscribeVehicleAction = createAction({
  auth: dimoAuth,
  name: "vehicle-events-unsubscribe-vehicle-action",
  classification: 'DESTRUCTIVE',
  displayName: "Unsubscribe Vehicle",
  description: "Unsubscribe a vehicle from a webhook.",
  audience: 'both',
  aiMetadata: { description: 'Remove one vehicle (by Token ID) from a specific webhook (by Webhook ID) so it stops firing for that vehicle. A targeted mutation; pick this for a single vehicle, versus Unsubscribe All Vehicles to detach every vehicle from the webhook at once.', idempotent: false },
  propertyGroups: [
    { key: 'subscription', display: 'section', label: 'Subscription', icon: 'inbox', props: ['webhookId', 'tokenId'] },
  ],
  props: {
    webhookId: webhookIdInput,
    tokenId: vehicleTokenIdInput,
  },
  async run(ctx) {
    const { webhookId, tokenId } = ctx.propsValue;
    const { clientId, apiKey, redirectUri } = ctx.auth.props;
    const dimo = new DimoClient({ clientId, apiKey, redirectUri });

    const developerJwt = await dimo.getDeveloperJwt();
    const tokenDID = await dimo.getVehicleTokenDID({ tokenId });

    return await dimo.unsubscribeVehicle({ 
      developerJwt, 
      webhookId, 
      tokenDID 
    });
  },
});

const unsubscribeAllVehiclesAction = createAction({
  auth: dimoAuth,
  name: "vehicle-events-unsubscribe-all-vehicles-action",
  classification: 'DESTRUCTIVE',
  displayName: "Unsubscribe All Vehicles",
  description: "Unsubscribe all vehicles from a webhook.",
  audience: 'both',
  aiMetadata: { description: 'Remove every subscribed vehicle from a given webhook (by Webhook ID) in one call, leaving the webhook itself intact. A bulk mutation; pick Unsubscribe Vehicle instead when you only need to detach a single vehicle.', idempotent: false },
  props: {
    webhookId: webhookIdInput,
  },
  async run(ctx) {
    return sendVehicleEventsRequest({ ctx, opKey: "unsubscribeAllVehicles" });
  },
});



export const vehicleEventsApiActions = [
  listWebhooksAction,
  upsertWebhookNumericAction,
  upsertWebhookBooleanAction,
  upsertWebhookEventAction,
  deleteWebhookAction,
  listSignalsAction,
  listSubscribedVehiclesAction,
  listVehicleSubscriptionsAction,
  subscribeVehicleAction,
  subscribeAllVehiclesAction,
  unsubscribeVehicleAction,
  unsubscribeAllVehiclesAction,
]
