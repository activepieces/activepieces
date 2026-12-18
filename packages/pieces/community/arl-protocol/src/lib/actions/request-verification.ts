import { createAction, Property } from '@activepieces/pieces-framework';
import { arlPost } from '../common/client';

export const requestVerificationAction = createAction({
	name: 'request_verification',
	displayName: 'Verify Code at a Commit',
	description: "Ask staked ARL validators to re-run a public repository's tests at an exact commit. Free; returns a request ID and a public proof page.",
	props: {
		repository: Property.ShortText({
			displayName: 'Repository URL',
			description: 'A public GitHub repository, for example https://github.com/owner/repo.',
			required: true,
		}),
		commit: Property.ShortText({
			displayName: 'Commit',
			description: 'The full 40-character commit id.',
			required: true,
		}),
		runtime: Property.StaticDropdown({
			displayName: 'Tests',
			required: false,
			defaultValue: 'node',
			options: {
				options: [
					{ label: 'node --test', value: 'node' },
					{ label: 'npm test (locked packages)', value: 'npm' },
					{ label: 'python -m unittest', value: 'python' },
					{ label: 'pytest (requirements.txt)', value: 'pytest' },
				],
			},
		}),
		directory: Property.ShortText({
			displayName: 'Directory',
			description: 'Optional subdirectory to run the tests in.',
			required: false,
		}),
	},
	async run({ propsValue }) {
		const body: Record<string, unknown> = {
			repository: propsValue.repository.trim(),
			commit: propsValue.commit.trim(),
			runtime: propsValue.runtime ?? 'node',
		};
		if (propsValue.directory) body['directory'] = propsValue.directory.trim();
		return await arlPost('/verifications', body);
	},
});
