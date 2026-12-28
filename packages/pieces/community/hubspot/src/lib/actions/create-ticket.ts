import { propertyValue } from '../common/property-value';
import { createAction, Property } from '@activepieces/pieces-framework';
import { Client } from '@hubspot/api-client';

import { MarkdownVariant } from '@activepieces/pieces-framework';
import { getHubspotAccessToken, hubspotAuth } from '../auth';
import { getDefaultPropertiesForObject, pipelineDropdown, pipelineStageDropdown, standardObjectDynamicProperties, standardObjectPropertiesDropdown } from '../common/props';
import { OBJECT_TYPE } from '../common/constants';
import { crmObjectOutputSchema } from '../output-schemas';

export const createTicketAction = createAction({
	auth: hubspotAuth,
	name: 'create-ticket',
	classification: 'WRITE',
	displayName: 'Create Ticket',
	description: 'Creates a ticket in HubSpot.',
	audience: 'both',
	aiMetadata: { description: 'Create a new HubSpot support ticket with a name, pipeline, and pipeline stage plus optional properties. Each call creates a separate ticket even for identical input, so it is not idempotent.', idempotent: false },
	outputSchema: crmObjectOutputSchema,
	propertyGroups: [
		{
			key: 'ticket',
			display: 'section',
			label: 'Ticket',
			icon: 'tag',
			props: ['ticketName'],
		},
		{
			key: 'pipeline',
			display: 'section',
			label: 'Pipeline',
			icon: 'sliders',
			props: ['pipelineId', 'pipelineStageId'],
		},
		{
			key: 'details',
			display: 'section',
			label: 'Details',
			icon: 'text',
			props: ['objectProperties'],
		},
	],
	props: {
		ticketName: Property.ShortText({
			displayName: 'Ticket Name',
			description: 'Shown as the ticket\'s subject in HubSpot.',
			required: true,
		}),
		pipelineId: pipelineDropdown({
			objectType: OBJECT_TYPE.TICKET,
			displayName: 'Ticket Pipeline',
			required: true,
		}),
		pipelineStageId: pipelineStageDropdown({
			objectType: OBJECT_TYPE.TICKET,
			displayName: 'Ticket Stage',
			required: true,
		}),
		objectProperties : standardObjectDynamicProperties(OBJECT_TYPE.TICKET, [
			'subject',
			'hs_pipeline',
			'hs_pipeline_stage',
		]),
		markdown: Property.MarkDown({
			variant: MarkdownVariant.INFO,
			value: `Returned by default: subject, content, source_type, createdate, hs_pipeline, hs_pipeline_stage, hs_resolution, hs_ticket_category, hs_ticket_id, hs_ticket_priority, hs_lastmodifieddate, hubspot_owner_id, hubspot_team_id.

Pick more under **Advanced**.`,
		}),
		additionalPropertiesToRetrieve: standardObjectPropertiesDropdown({
			objectType: OBJECT_TYPE.TICKET,
			displayName: 'Additional Properties to Retrieve',
			required: false,
			advanced: true,
		}),
	},
	async run(context) {
		const {
			ticketName,
			pipelineId,
			pipelineStageId,
		} = context.propsValue;
		const objectProperties = context.propsValue.objectProperties??{};
		const additionalPropertiesToRetrieve = context.propsValue.additionalPropertiesToRetrieve??[];


		const ticketProperties: Record<string, string> = {
			subject: ticketName,
			hs_pipeline: pipelineId!,
			hs_pipeline_stage: pipelineStageId!,
		};

		// Add additional properties to the ticketProperties object
		Object.entries(objectProperties).forEach(([key, value]) => {
			if (Array.isArray(value) && value.length === 0) {
				return;
			}
			ticketProperties[key] = propertyValue.format({ name: key, value });
		});

		const client = new Client({ accessToken: getHubspotAccessToken(context.auth) });

		const createdTicket = await client.crm.tickets.basicApi.create({
			properties: ticketProperties,
		});

		// Retrieve default properties for the ticket and merge with additional properties to retrieve
		const defaultTicketProperties = getDefaultPropertiesForObject(OBJECT_TYPE.TICKET);

		const ticketDetails = await client.crm.tickets.basicApi.getById(createdTicket.id, [
			...defaultTicketProperties,
			...additionalPropertiesToRetrieve,
		]);

		return ticketDetails;
	},
});
