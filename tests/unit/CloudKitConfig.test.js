import { describe, it, expect } from 'vitest';
import { readCloudKitConfig, toCloudKitConfigure, DEFAULT_CONTAINER, SIGN_IN_BUTTON_ID } from '../../app/src/services/icloud/CloudKitConfig.js';

describe('readCloudKitConfig', () => {
    it('is disabled without an API token', () => {
        expect(readCloudKitConfig({})).toEqual({ containerIdentifier: DEFAULT_CONTAINER, apiToken: '', environment: 'production', enabled: false });
    });

    it('reads the container, token and environment', () => {
        const config = readCloudKitConfig({ VITE_CLOUDKIT_CONTAINER: 'iCloud.x', VITE_CLOUDKIT_API_TOKEN: ' tok ', VITE_CLOUDKIT_ENVIRONMENT: 'Development' });
        expect(config).toEqual({ containerIdentifier: 'iCloud.x', apiToken: 'tok', environment: 'development', enabled: true });
    });

    it('falls back to production for an unknown environment', () => {
        expect(readCloudKitConfig({ VITE_CLOUDKIT_API_TOKEN: 't', VITE_CLOUDKIT_ENVIRONMENT: 'staging' }).environment).toBe('production');
    });
});

describe('toCloudKitConfigure', () => {
    it('wires API-token auth with Apple sign-in buttons', () => {
        const { containers: [c] } = toCloudKitConfigure(readCloudKitConfig({ VITE_CLOUDKIT_API_TOKEN: 't' }));
        expect(c.apiTokenAuth).toMatchObject({ apiToken: 't', persist: true, signInButton: { id: SIGN_IN_BUTTON_ID } });
        expect(c.environment).toBe('production');
    });
    it('accepts the unprefixed CLOUDKIT_* names', () => {
        const config = readCloudKitConfig({ CLOUDKIT_API_TOKEN: 'tok', CLOUDKIT_ENVIRONMENT: 'development' });
        expect(config).toMatchObject({ apiToken: 'tok', environment: 'development', enabled: true });
    });
});
