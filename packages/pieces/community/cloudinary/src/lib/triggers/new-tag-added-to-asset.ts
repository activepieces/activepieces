
import {
    DedupeStrategy,
    HttpMethod,
    Polling,
    pollingHelper,
} from '@activepieces/pieces-common';
import {
    AppConnectionValueForAuthProperty,
    PiecePropValueSchema,
    Property,
    StaticPropsValue,
    TriggerStrategy,
    createTrigger,
} from '@activepieces/pieces-framework';
import { cloudinaryAuth } from '../common/auth';
import { makeRequest } from '../common/client';
import dayjs from 'dayjs';
import { newTagAddedToAssetOutputSchema } from '../output-schemas';

const props = {
    resource_type: Property.StaticDropdown({
        displayName: 'Resource Type',
        description: 'Which kind of asset to watch.',
        required: false,
        options: {
            options: [
                { label: 'Image', value: 'image' },
                { label: 'Video', value: 'video' },
                { label: 'Raw File', value: 'raw' },
            ],
        },
        defaultValue: 'image',
    }),
    asset_folder: Property.ShortText({
        displayName: 'Folder Path',
        description: 'Only watch assets whose public ID starts with this path.',
        placeholder: 'samples/',
        required: false,
    }),
};

const polling: Polling<AppConnectionValueForAuthProperty<typeof cloudinaryAuth>, StaticPropsValue<typeof props>> = {
    strategy: DedupeStrategy.TIMEBASED,
    items: async ({ auth, propsValue, lastFetchEpochMS }) => {
        const resourceType = propsValue.resource_type || 'image';
        const endpoint = `/resources/${resourceType}`;
        
        const queryParams: Record<string, string | number> = { max_results: 500 };
        if (propsValue.asset_folder && propsValue.asset_folder.trim()) {
            queryParams['prefix'] = propsValue.asset_folder.trim();
        }
        
        const response = await makeRequest(auth, HttpMethod.GET, endpoint, undefined, queryParams);
        const items = response.resources || [];
        
        return items
            .filter((item: any) => {
                const tagUpdatedAt = item.last_updated?.tags_updated_at;
                if (!tagUpdatedAt) return false;
                
                const updatedTime = dayjs(tagUpdatedAt).valueOf();
                return updatedTime > (lastFetchEpochMS || 0);
            })
            .map((item: any) => {
                const tagUpdatedAt = item.last_updated?.tags_updated_at;
                return {
                    epochMilliSeconds: dayjs(tagUpdatedAt).valueOf(),
                    data: {
                        ...item,
                        trigger_type: 'tag_added',
                        tags_updated_at: tagUpdatedAt,
                    },
                };
            });
    },
};

export const newTagAddedToAsset = createTrigger({
    auth: cloudinaryAuth,
    name: 'new_tag_added_to_asset',
    outputSchema: newTagAddedToAssetOutputSchema,
    classification: 'READ',
    displayName: 'New Tag Added to Asset',
    description: 'Triggers when a tag is added to an asset in Cloudinary.',
    aiMetadata: {
      description: 'Fires when an existing Cloudinary asset has its tags updated, detected via the asset tags-updated timestamp, optionally scoped to a resource type and folder. Each event represents one asset whose tags changed.',
    },
    props,
    sampleData: {
        "asset_id": "d78ae88939e267ca6f3b5a352648259d",
        "public_id": "sample_image",
        "format": "png",
        "version": 1752588559,
        "resource_type": "image",
        "type": "upload",
        "created_at": "2025-07-15T14:09:19Z",
        "bytes": 13685,
        "width": 667,
        "height": 276,
        "asset_folder": "",
        "display_name": "sample_image",
        "tags": ["nature", "landscape", "sunset"],
        "url": "http://res.cloudinary.com/<cloud_name>/image/upload/v1752588559/sample_image.png",
        "secure_url": "https://res.cloudinary.com/<cloud_name>/image/upload/v1752588559/sample_image.png",
        "last_updated": {
            "tags_updated_at": "2025-07-15T17:37:12+00:00",
            "updated_at": "2025-07-15T17:37:12+00:00"
        },
        "trigger_type": "tag_added",
        "tags_updated_at": "2025-07-15T17:37:12+00:00"
    },
    type: TriggerStrategy.POLLING,
    async onEnable(context) {
        await pollingHelper.onEnable(polling, context);
    },
    async onDisable(context) {
        await pollingHelper.onDisable(polling, context);
    },
    async test(context) {
        return await pollingHelper.test(polling, context);
    },
    async run(context) {
        return await pollingHelper.poll(polling, context);
    },
});