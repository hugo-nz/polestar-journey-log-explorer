import { CLOUDKIT_JS_URL, toCloudKitConfigure } from './CloudKitConfig.js';

/**
 * Loads Apple's CloudKit JS from its CDN once, configures it and hands back
 * the default container. Kept apart from the sync logic so that logic can be
 * tested without a DOM or network.
 */
let loading = null;

const loadScript = (src) => new Promise((resolve, reject) => {
    if (window.CloudKit) { resolve(window.CloudKit); return; }
    const script = document.createElement('script');
    script.src = src;
    script.async = true;
    script.onload = () => (window.CloudKit ? resolve(window.CloudKit) : reject(new Error('CloudKit JS loaded but did not define CloudKit')));
    script.onerror = () => reject(new Error('Could not load CloudKit JS from Apple. Check your connection or content blockers.'));
    document.head.appendChild(script);
});

export const loadCloudKitContainer = (config) => {
    if (!loading) {
        loading = loadScript(CLOUDKIT_JS_URL)
            .then((CloudKit) => {
                CloudKit.configure(toCloudKitConfigure(config));
                return CloudKit.getDefaultContainer();
            })
            .catch((error) => {
                loading = null;
                throw error;
            });
    }
    return loading;
};
