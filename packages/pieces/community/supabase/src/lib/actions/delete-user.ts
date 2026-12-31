import { createAction, Property } from '@activepieces/pieces-framework';
import { supabaseAuth } from '../auth';
import { supabaseClient } from '../common/client';
import { deleteUserActionOutputSchema } from '../output-schemas';

export const deleteUser = createAction({
    name: 'delete_user',
    classification: 'DESTRUCTIVE',
    displayName: 'Delete User',
    description: 'Permanently deletes a user from the project\'s Auth system. Requires the Service Role Key.',
    audience: 'both',
    aiMetadata: {
        description: "Permanently deletes a user from Auth by ID, removing their ability to sign in. Requires the Service Role Key. Use only once you have confirmed the user ID (Get User or List Users first) — this cannot be undone. Idempotent: deleting an already-deleted user ID errors without further effect.",
        idempotent: true,
    },
    auth: supabaseAuth,
    props: {
        userId: Property.ShortText({
            displayName: 'User ID',
            description: 'Find it under Authentication, Users in Supabase.',
            placeholder: '00000000-0000-0000-0000-000000000000',
            required: true,
        }),
    },
    outputSchema: deleteUserActionOutputSchema,
    async run(context) {
        const { userId } = context.propsValue;
        const { url, apiKey } = context.auth.props;
        const supabase = supabaseClient.create({ auth: { url, apiKey } });

        const { error } = await supabase.auth.admin.deleteUser(userId);

        if (error) {
            throw new Error(`Failed to delete user: ${error.message}`);
        }

        return {
            success: true,
        };
    },
});
