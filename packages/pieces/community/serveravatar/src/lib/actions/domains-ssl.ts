import { HttpMethod } from '@activepieces/pieces-common';
import { Property } from '@activepieces/pieces-framework';
import { serveravatarActions } from '../common/actions';
import { serveravatarApi } from '../common/client';
import { serveravatarProps } from '../common/props';

export const domainAndSslActions = [
  serveravatarActions.finder({
    name: 'find_application_domains',
    displayName: 'Find Application Domains',
    description: 'List the domains of an application',
    ai: 'Lists the domains of one ServerAvatar application as rows with the domain, whether its DNS has reached the server and whether it has automatic SSL. Use it to find the ID of a domain before removing it or making it primary.',
    props: serveravatarProps.onApplication(),
    path: (props) => domainsPath(props),
  }),
  serveravatarActions.simple({
    name: 'add_application_domain',
    displayName: 'Add Domain to Application',
    description: 'Add another domain or subdomain to an application',
    ai: 'Adds one more domain or subdomain to a ServerAvatar application. The SSL certificate does not cover it until Install SSL Certificate runs again. A domain that is already on the server is refused.',
    idempotent: false,
    classification: 'WRITE',
    props: {
      ...serveravatarProps.onApplication(),
      domain: Property.ShortText({
        displayName: 'Domain',
        description:
          'The domain or subdomain to add, for example shop.example.com. Point its DNS at the server, and install the SSL certificate again afterwards so that it covers the new domain.',
        required: true,
      }),
    },
    request: (props) => ({
      method: HttpMethod.POST,
      path: domainsPath(props),
      body: { domain: serveravatarProps.need({ value: props['domain'], label: 'Domain' }) },
    }),
    key: 'application_domain',
  }),
  serveravatarActions.simple({
    name: 'remove_application_domain',
    displayName: 'Remove Domain from Application',
    description: 'Remove a domain from an application. The primary domain cannot be removed.',
    ai: 'Removes one domain from a ServerAvatar application, so the site stops answering on it. It cannot be undone except by adding the domain again. ServerAvatar refuses to remove the primary domain: use Set Primary Domain first.',
    idempotent: false,
    classification: 'DESTRUCTIVE',
    props: {
      ...serveravatarProps.onApplication(),
      domainId: serveravatarProps.domain({ description: 'The domain to remove.' }),
    },
    request: (props) => ({ method: HttpMethod.DELETE, path: domainPath(props) }),
  }),
  serveravatarActions.simple({
    name: 'set_primary_domain',
    displayName: 'Set Primary Domain',
    description: 'Make one of the domains of an application its primary domain',
    ai: 'Makes a domain that is already on a ServerAvatar application its primary domain. Add the domain with Add Domain to Application first. For a WordPress site turn on Update WordPress URLs so WordPress uses the new domain. Safe to retry.',
    idempotent: true,
    classification: 'WRITE',
    props: {
      ...serveravatarProps.onApplication(),
      domainId: serveravatarProps.domain({ description: 'The domain to make primary. Add it to the application first.' }),
      updateWordpressUrls: Property.Checkbox({
        displayName: 'Update WordPress URLs',
        description: 'Turn on when the application is a WordPress site, so that WordPress uses the new domain in its own addresses.',
        required: false,
        defaultValue: false,
      }),
      forceHttps: Property.Checkbox({
        displayName: 'Use HTTPS in WordPress URLs',
        description: 'Only used when Update WordPress URLs is on: write the WordPress addresses with https.',
        required: false,
        defaultValue: false,
      }),
    },
    request: (props) => ({
      method: HttpMethod.PATCH,
      path: domainPath(props),
      body: {
        is_wordpress_url_update: props['updateWordpressUrls'] === true,
        ...(props['updateWordpressUrls'] === true ? { forceHttps: props['forceHttps'] === true } : {}),
      },
    }),
  }),
  serveravatarActions.simple({
    name: 'install_ssl_certificate',
    displayName: 'Install SSL Certificate',
    description:
      'Install an SSL certificate on an application. The DNS of every domain must already point at the server. Install it again after you add a domain.',
    ai: 'Installs an SSL certificate on a ServerAvatar application: one that ServerAvatar issues automatically, or your own certificate and private key. The DNS of the domains must already point at the server, or ServerAvatar answers that DNS propagation is not done. Run it again after adding a domain so the certificate covers it.',
    idempotent: false,
    classification: 'WRITE',
    props: {
      ...serveravatarProps.onApplication(),
      sslType: serveravatarProps.choice({
        displayName: 'Certificate Type',
        description: 'Automatic lets ServerAvatar issue the certificate for you. Custom installs the certificate you paste in the Advanced section.',
        required: true,
        defaultValue: 'automatic',
        options: [
          { label: 'Automatic', value: 'automatic' },
          { label: 'Custom (your own certificate)', value: 'custom' },
        ],
      }),
      forceHttps: Property.Checkbox({
        displayName: 'Force HTTPS',
        description: 'Send visitors who open the site with http to https.',
        required: false,
        defaultValue: false,
      }),
      certificate: pem({ displayName: 'Certificate', what: 'certificate file' }),
      privateKey: pem({ displayName: 'Private Key', what: 'private key file' }),
      chainFile: pem({ displayName: 'Chain File', what: 'chain (CA bundle) file. Optional' }),
    },
    request: (props) => {
      const sslType = serveravatarProps.need({ value: props['sslType'], label: 'Certificate Type' });
      const custom = serveravatarApi.defined({
        ssl_certificate: serveravatarApi.text(props['certificate']),
        private_key: serveravatarApi.text(props['privateKey']),
        chain_file: serveravatarApi.text(props['chainFile']),
      });
      if (sslType === 'custom' && (custom['ssl_certificate'] === undefined || custom['private_key'] === undefined)) {
        throw new Error('A custom certificate needs the Certificate and the Private Key. Paste both in the Advanced section.');
      }
      return {
        method: HttpMethod.POST,
        path: sslPath(props),
        body: { ssl_type: sslType, force_https: props['forceHttps'] === true, ...(sslType === 'custom' ? custom : {}) },
      };
    },
  }),
  serveravatarActions.simple({
    name: 'get_ssl_certificate',
    displayName: 'Get SSL Certificate',
    description: 'Read the SSL certificate of an application: issuer, domains and expiry date',
    ai: 'Reads the SSL certificate of one ServerAvatar application: whether one is installed, its issuer, domains, issue and expiry dates, days left, and whether HTTPS is forced. Use it to check for a certificate that is about to expire.',
    idempotent: true,
    classification: 'READ',
    props: serveravatarProps.onApplication(),
    request: (props) => ({ method: HttpMethod.GET, path: sslPath(props) }),
  }),
  serveravatarActions.simple({
    name: 'remove_ssl_certificate',
    displayName: 'Remove SSL Certificate',
    description: 'Uninstall the SSL certificate of an application. The site is then served without https.',
    ai: 'Uninstalls the SSL certificate of one ServerAvatar application, so the site is no longer served over https and browsers warn visitors who use an https address. Use Install SSL Certificate to put one back.',
    idempotent: false,
    classification: 'DESTRUCTIVE',
    props: serveravatarProps.onApplication(),
    request: (props) => ({ method: HttpMethod.DELETE, path: sslPath(props) }),
  }),
  serveravatarActions.define({
    name: 'set_force_https',
    displayName: 'Set Force HTTPS',
    description: 'Turn the redirect from http to https on or off for an application',
    ai: 'Turns the redirect from http to https on or off for one ServerAvatar application. It reads the current state first and changes nothing when the redirect is already as wanted, so it is safe to retry. Turning it on needs an installed SSL certificate, and ServerAvatar refuses without one.',
    idempotent: true,
    classification: 'WRITE',
    props: {
      ...serveravatarProps.onApplication(),
      state: serveravatarProps.choice({
        displayName: 'Force HTTPS',
        description: 'On sends visitors who open the site with http to https. Off lets them stay on http.',
        required: true,
        options: [
          { label: 'On', value: 'on' },
          { label: 'Off', value: 'off' },
        ],
      }),
    },
    run: async ({ token, props }) => {
      const state = serveravatarProps.need({ value: props['state'], label: 'Force HTTPS' });
      if (state !== 'on' && state !== 'off') {
        throw new Error('Force HTTPS must be "on" or "off".');
      }
      const wanted = state === 'on';
      const path = sslPath(props);
      const current = serveravatarApi.one({ body: await serveravatarApi.call({ token, method: HttpMethod.GET, path }) })['force_https'];
      const known = typeof current === 'boolean' || serveravatarApi.number(current) !== undefined;
      if (known && (current === true || serveravatarApi.number(current) === 1) === wanted) {
        return { force_https: wanted, changed: false, message: `Force HTTPS was already ${state}.` };
      }
      const answer = await serveravatarApi.call({
        token,
        method: HttpMethod.GET,
        path: `${path}/${wanted ? 'force-https' : 'stop-force-https'}`,
      });
      return { force_https: wanted, changed: true, message: serveravatarApi.one({ body: answer })['message'] ?? null };
    },
  }),
];

function domainsPath(props: Record<string, unknown>): string {
  return `${serveravatarProps.applicationPath(props)}/application-domains`;
}

function domainPath(props: Record<string, unknown>): string {
  return `${domainsPath(props)}/${serveravatarProps.segment({ value: props['domainId'], label: 'Domain' })}`;
}

function sslPath(props: Record<string, unknown>): string {
  return `${serveravatarProps.applicationPath(props)}/ssl`;
}

function pem({ displayName, what }: { displayName: string; what: string }) {
  return Property.LongText({
    displayName,
    description: `Only for a custom certificate: the full text of the ${what}.`,
    required: false,
    advanced: true,
  });
}
