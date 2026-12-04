/**
 * CloudKit settings for reading Polaren's trips from the user's iCloud.
 * Everything comes from Vite env vars at build time; without an API token
 * the iCloud feature is hidden and the app is the plain file explorer.
 *
 *   VITE_CLOUDKIT_CONTAINER    iCloud container id (Polaren's by default)
 *   VITE_CLOUDKIT_API_TOKEN    web API token from CloudKit Console
 *   VITE_CLOUDKIT_ENVIRONMENT  'production' (default) or 'development'
 *
 * The unprefixed CLOUDKIT_* names work too (exposed via envPrefix in vite.config.js).
 */
export const DEFAULT_CONTAINER = 'iCloud.hventer.Polaren-V3';
export const CLOUDKIT_JS_URL = 'https://cdn.apple-cloudkit.com/ck/2/cloudkit.js';
export const SIGN_IN_BUTTON_ID = 'polaren-apple-sign-in';
export const SIGN_OUT_BUTTON_ID = 'polaren-apple-sign-out';

const ENVIRONMENTS = ['development', 'production'];

const read = (env, name) => String(env[`VITE_CLOUDKIT_${name}`] || env[`CLOUDKIT_${name}`] || '').trim();

export const readCloudKitConfig = (env = {}) => {
    const apiToken = read(env, 'API_TOKEN');
    const environment = read(env, 'ENVIRONMENT').toLowerCase();
    return {
        containerIdentifier: read(env, 'CONTAINER') || DEFAULT_CONTAINER,
        apiToken,
        environment: ENVIRONMENTS.includes(environment) ? environment : 'production',
        enabled: apiToken.length > 0,
    };
};

/** The object CloudKit.configure expects, with Apple's own sign-in and sign-out buttons. */
export const toCloudKitConfigure = (config) => ({
    containers: [{
        containerIdentifier: config.containerIdentifier,
        environment: config.environment,
        apiTokenAuth: {
            apiToken: config.apiToken,
            persist: true,
            signInButton: { id: SIGN_IN_BUTTON_ID, theme: 'black' },
            signOutButton: { id: SIGN_OUT_BUTTON_ID, theme: 'black' },
        },
    }],
});
