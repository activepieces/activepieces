import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpError } from '@activepieces/pieces-common';
import { dimoAuth } from '../../auth';
import { DimoClient } from '../../common/helpers';
import { TelemetryQueries } from '../../common/queries';
import { vehicleTokenIdInput } from '../../common/props';
import { dimoTelemetry } from '../../common/telemetry';


const telemetryApiDateInputProps = {
    startDate: Property.DateTime({
        displayName: 'Start Date',
        description: 'In UTC.',
        required: true,
        width: 'half',
        placeholder: '2026-07-07',
    }),
    endDate: Property.DateTime({
        displayName: 'End Date',
        description: 'In UTC.',
        required: true,
        width: 'half',
        placeholder: '2026-07-09',
    }),
    interval: Property.ShortText({
        displayName: 'Interval',
        description: 'Length of each time step, such as 1m, 1h or 24h.',
        required: true,
        placeholder: '1h',
    }),
}

const { interval, ...telemetryApiDateInputPropsWithoutInterval } = telemetryApiDateInputProps;

const telemetryApiCustomQueryAction = createAction({
	auth: dimoAuth,
	name: 'telemetry-custom-query',
	classification: 'WRITE',
	displayName: 'Run Telemetry Query',
	description: 'Query DIMO Telemetry API using a custom GraphQL query.',
	audience: 'both',
	aiMetadata: { description: 'Run an arbitrary GraphQL query against the DIMO Telemetry API for one vehicle (by token ID), passing the raw query string and optional variables. Read-only escape hatch for telemetry data not covered by the purpose-built telemetry actions; pick a specific action (Get Signal History, Get Daily Average Speed, Get Maximum Speed, Get Vehicle Events, Get Latest VIN Credential) when one fits, and use this only for custom shapes.', idempotent: true },
	propertyGroups: [
		{ key: 'vehicle', display: 'section', label: 'Vehicle', icon: 'location', props: ['vehicleTokenId'] },
		{ key: 'query', display: 'section', label: 'Query', icon: 'code', props: ['customQuery', 'variables'] },
	],
	props: {
		customQuery: Property.LongText({
			displayName: 'GraphQL Query',
			required: true,
			placeholder: 'query { availableSignals(tokenId: 17) }',
		}),
		variables: Property.Json({
			displayName: 'Variables',
			description: 'Values for the variables declared in the query, as JSON.',
			required: false,
		}),
		vehicleTokenId: vehicleTokenIdInput,
	},
	async run(context) {
		const { clientId, apiKey, redirectUri } = context.auth.props;

		const { customQuery, vehicleTokenId, variables = {} } = context.propsValue;

		const dimo = new DimoClient({
			clientId,
			apiKey,
			redirectUri,
		});

		try {
			const developerJwt = await dimo.getDeveloperJwt();

			const vehicleJwt = await dimo.getVehicleJwt({ developerJwt, tokenId: vehicleTokenId });

			const response = await dimo.sendTelemetryGraphQLRequest({
				vehiclejwt: vehicleJwt,
				query: customQuery,
				variables,
			});

			return response;
		} catch (err) {
			const message = (err as HttpError).message;
			throw new Error(message);
		}
	},
});

const availableSignalsAction = createAction({
	auth: dimoAuth,
	name: 'telemetry-available-signals',
	classification: 'READ',
	displayName: 'Get Available Signals',
	description: 'Get a list of available signals for a specific vehicle.',
	audience: 'both',
	aiMetadata: { description: 'List which telemetry signals are available for a specific vehicle (by token ID), so an agent can discover what data the vehicle reports before querying values. Read-only and idempotent; pick this to enumerate signal names, not to retrieve their time-series values (use Get Signal History for that).', idempotent: true },
	props: {
		vehicleTokenId: vehicleTokenIdInput,
	},
	async run(context) {
		const { clientId, apiKey, redirectUri } = context.auth.props;
		const { vehicleTokenId } = context.propsValue;

		const dimo = new DimoClient({
			clientId,
			apiKey,
			redirectUri,
		});

		try {
			const developerJwt = await dimo.getDeveloperJwt();

			const vehicleJwt = await dimo.getVehicleJwt({ developerJwt, tokenId: vehicleTokenId });

			const query = TelemetryQueries.avaiableSignals.replace('<tokenId>', String(vehicleTokenId));

			const response = await dimo.sendTelemetryGraphQLRequest({
				vehiclejwt: vehicleJwt,
				query,
				variables: {},
			});

			return response;
		} catch (err) {
			const message = (err as HttpError).message;
			throw new Error(message);
		}
	},
});

const signalsAction = createAction({
	auth: dimoAuth,
	name: 'telemetry-signals',
	classification: 'READ',
	displayName: 'Get Signal History',
	description: 'Get location, speed, range and temperature readings over time.',
	audience: 'both',
	aiMetadata: { description: 'Retrieve telemetry signal values for a specific vehicle (by token ID) over a UTC start/end window, aggregated at a given interval (e.g. 1s, 1m, 1h). Read-only historical read; pick this for the vehicle\'s actual signal data over time, and use Get Available Signals first if you need to know which signals exist.', idempotent: true },
	propertyGroups: [
		{ key: 'vehicle', display: 'section', label: 'Vehicle', icon: 'location', props: ['vehicleTokenId'] },
		{ key: 'time', display: 'section', label: 'Time range', icon: 'calendar', props: ['startDate', 'endDate', 'interval'] },
	],
	props: {
		vehicleTokenId: vehicleTokenIdInput,
        ...telemetryApiDateInputProps,
	},
	async run(context) {
		const { clientId, apiKey, redirectUri } = context.auth.props;
		const { vehicleTokenId, startDate, endDate, interval } = context.propsValue;

		const dimo = new DimoClient({
			clientId,
			apiKey,
			redirectUri,
		});

		try {
			const developerJwt = await dimo.getDeveloperJwt();

			const vehicleJwt = await dimo.getVehicleJwt({ developerJwt, tokenId: vehicleTokenId });

			const query = TelemetryQueries.signals
				.replace('<tokenId>', String(vehicleTokenId))
				.replace('<startDate>', startDate)
				.replace('<endDate>', endDate)
				.replace('<interval>', interval);
			const response = await dimo.sendTelemetryGraphQLRequest({
				vehiclejwt: vehicleJwt,
				query,
				variables: {},
			});

			return dimoTelemetry.flattenLocation({ response });
		} catch (err) {
			const message = (err as HttpError).message;
			throw new Error(message);
		}
	},
});


const getDailyAvgSpeedOfVehicleAction = createAction({
	auth: dimoAuth,
	name: 'telemetry-daily-avg-speed',
	classification: 'READ',
	displayName: 'Get Daily Average Speed',
	description: 'Get the average speed of a vehicle for each day in a period.',
	audience: 'both',
	aiMetadata: { description: 'Get a vehicle\'s daily average speed over a UTC start/end window (by token ID). Read-only aggregate computed by DIMO, so it is idempotent; pick this for average-speed analytics, versus Get Maximum Speed for the peak value over the same period.', idempotent: true },
	propertyGroups: [
		{ key: 'vehicle', display: 'section', label: 'Vehicle', icon: 'location', props: ['vehicleTokenId'] },
		{ key: 'time', display: 'section', label: 'Time range', icon: 'calendar', props: ['startDate', 'endDate'] },
	],
	props: {
		vehicleTokenId: vehicleTokenIdInput,
        ...telemetryApiDateInputPropsWithoutInterval,
	},
	async run(context) {
		const { clientId, apiKey, redirectUri } = context.auth.props;
		const { vehicleTokenId, startDate, endDate } = context.propsValue;

		const dimo = new DimoClient({
			clientId,
			apiKey,
			redirectUri,
		});

		try {
			const developerJwt = await dimo.getDeveloperJwt();

			const vehicleJwt = await dimo.getVehicleJwt({ developerJwt, tokenId: vehicleTokenId });

			const query = TelemetryQueries.getDailyAvgSpeedOfVehicle
				.replace('<tokenId>', String(vehicleTokenId))
				.replace('<startDate>', startDate)
				.replace('<endDate>', endDate);

			const response = await dimo.sendTelemetryGraphQLRequest({
				vehiclejwt: vehicleJwt,
				query,
				variables: {},
			});

			return response;
		} catch (err) {
			const message = (err as HttpError).message;
			throw new Error(message);
		}
	},
});

const getEvents = createAction({
	auth: dimoAuth,
	name: 'telemetry-event',
	classification: 'SEARCH',
	displayName: 'Get Vehicle Events',
	description: 'Get the vehicle events over a specific time period.',
	audience: 'both',
	aiMetadata: { description: 'Retrieve discrete vehicle events (e.g. trips, status changes) for a specific vehicle (by token ID) over a UTC start/end window. Read-only and idempotent; pick this for event records over a period rather than continuous signal samples (Get Signal History) or speed aggregates (Get Daily Average Speed / Get Maximum Speed).', idempotent: true },
	propertyGroups: [
		{ key: 'vehicle', display: 'section', label: 'Vehicle', icon: 'location', props: ['vehicleTokenId'] },
		{ key: 'time', display: 'section', label: 'Time range', icon: 'calendar', props: ['startDate', 'endDate'] },
	],
	props: {
		vehicleTokenId: vehicleTokenIdInput,
	...telemetryApiDateInputPropsWithoutInterval,
    },
	async run(context) {
		const { clientId, apiKey, redirectUri } = context.auth.props;
		const { vehicleTokenId, startDate, endDate } = context.propsValue;

		const dimo = new DimoClient({
			clientId,
			apiKey,
			redirectUri,
		});

        try {
			const developerJwt = await dimo.getDeveloperJwt();

			const vehicleJwt = await dimo.getVehicleJwt({ developerJwt, tokenId: vehicleTokenId });

			const query = TelemetryQueries.getEvents
				.replace('<tokenId>', String(vehicleTokenId))
				.replace('<startDate>', startDate)
				.replace('<endDate>', endDate);

			const response = await dimo.sendTelemetryGraphQLRequest({
				vehiclejwt: vehicleJwt,
				query,
				variables: {},
			});

			return response;
		} catch (err) {
			const message = (err as HttpError).message;
			throw new Error(message);
		}
    },
});

const getMaxSpeedOfVehicleAction = createAction({
	auth: dimoAuth,
	name: 'telemetry-max-speed',
	classification: 'READ',
	displayName: 'Get Maximum Speed',
	description: 'Get the top speed of a vehicle for each time step in a period.',
	audience: 'both',
	aiMetadata: { description: 'Get a vehicle\'s maximum speed over a UTC start/end window at a given sampling interval (by token ID). Read-only aggregate, so it is idempotent; pick this for the peak speed reached, versus Get Daily Average Speed for the average over the same period.', idempotent: true },
	propertyGroups: [
		{ key: 'vehicle', display: 'section', label: 'Vehicle', icon: 'location', props: ['vehicleTokenId'] },
		{ key: 'time', display: 'section', label: 'Time range', icon: 'calendar', props: ['startDate', 'endDate', 'interval'] },
	],
	props: {
		vehicleTokenId: vehicleTokenIdInput,
        ...telemetryApiDateInputProps,
	},
	async run(context) {
		const { clientId, apiKey, redirectUri } = context.auth.props;
		const { vehicleTokenId, startDate, endDate, interval } = context.propsValue;

		const dimo = new DimoClient({
			clientId,
			apiKey,
			redirectUri,
		});

		try {
			const developerJwt = await dimo.getDeveloperJwt();

			const vehicleJwt = await dimo.getVehicleJwt({ developerJwt, tokenId: vehicleTokenId });

			const query = TelemetryQueries.getMaxSpeedOfVehicle
				.replace('<tokenId>', String(vehicleTokenId))
				.replace('<startDate>', startDate)
				.replace('<endDate>', endDate)
				.replace('<interval>', interval);

			const response = await dimo.sendTelemetryGraphQLRequest({
				vehiclejwt: vehicleJwt,
				query,
				variables: {},
			});

			return response;
		} catch (err) {
			const message = (err as HttpError).message;
			throw new Error(message);
		}
	},
});

const getVinVcLatestAction = createAction({
	auth: dimoAuth,
	name: 'telemetry-vin-vc-latest',
	classification: 'READ',
	displayName: 'Get Latest VIN Credential',
	description: 'Get the VIN from the latest VIN credential of a vehicle.',
	audience: 'both',
	aiMetadata: { description: 'Read the most recent VIN Verifiable Credential already on record for a specific vehicle (by token ID). Read-only and idempotent; pick this to fetch the existing latest VIN VC, versus the Create VIN Credential action which mints a new credential.', idempotent: true },
	props: {
		vehicleTokenId: vehicleTokenIdInput,
	},
	async run(context) {
		const { clientId, apiKey, redirectUri } = context.auth.props;

		const { vehicleTokenId } = context.propsValue;

		const dimo = new DimoClient({
			clientId,
			apiKey,
			redirectUri,
		});

		try {
			const developerJwt = await dimo.getDeveloperJwt();

			const vehicleJwt = await dimo.getVehicleJwt({ developerJwt, tokenId: vehicleTokenId });

			const query = TelemetryQueries.getVinVcLatest.replace('<tokenId>', String(vehicleTokenId));

			const response = await dimo.sendTelemetryGraphQLRequest({
				vehiclejwt: vehicleJwt,
				query,
				variables: {},
			});

			return response;
		} catch (err) {
			const message = (err as HttpError).message;
			throw new Error(message);
		}
	},
});

export const telemetryApiActions = [
	telemetryApiCustomQueryAction,
	availableSignalsAction,
	signalsAction,
	getDailyAvgSpeedOfVehicleAction,
	getEvents,
	getMaxSpeedOfVehicleAction,
	getVinVcLatestAction,
];
