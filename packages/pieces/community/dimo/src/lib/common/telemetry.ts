function flattenLocation({ response }: { response: unknown }): unknown {
	if (!isRecord(response)) {
		return response;
	}
	const data = response['data'];
	if (!isRecord(data)) {
		return response;
	}
	const signals = data['signals'];
	if (!Array.isArray(signals)) {
		return response;
	}
	return {
		...response,
		data: {
			...data,
			signals: signals.map((row: unknown) => flattenRow({ row })),
		},
	};
}

function flattenRow({ row }: { row: unknown }): unknown {
	if (!isRecord(row)) {
		return row;
	}
	const { currentLocationCoordinates, ...rest } = row;
	const coordinates = isRecord(currentLocationCoordinates) ? currentLocationCoordinates : {};
	return {
		...rest,
		currentLocationLatitude: coordinates['latitude'] ?? null,
		currentLocationLongitude: coordinates['longitude'] ?? null,
	};
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export const dimoTelemetry = {
	flattenLocation,
};
