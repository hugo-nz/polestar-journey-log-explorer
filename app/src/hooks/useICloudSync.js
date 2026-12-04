import { useCallback, useEffect, useRef, useState } from 'react';
import { readCloudKitConfig } from '../services/icloud/CloudKitConfig';
import { loadCloudKitContainer } from '../services/icloud/CloudKitLoader';
import { PolarenCloudSync, LocalStorageSyncCache } from '../services/icloud/PolarenCloudSync';
import { recordsToSource } from '../services/icloud/PolarenTripMapper';

export const cloudKitConfig = readCloudKitConfig(import.meta.env);

const cacheFor = (user) => new LocalStorageSyncCache(`${cloudKitConfig.containerIdentifier}:${cloudKitConfig.environment}:${user?.userRecordName ?? 'unknown'}`);

/**
 * Sign in with Apple and read Polaren's trips from iCloud. Once `ready`
 * (the saved journey has been restored), a signed-in user is synced
 * automatically and every result is handed to `onSource` as a parsed source.
 *
 * status: 'disabled' | 'loading' | 'signed-out' | 'syncing' | 'ready' | 'error'
 */
export function useICloudSync({ ready, onSource }) {
    const enabled = cloudKitConfig.enabled;
    const [status, setStatus] = useState(enabled ? 'loading' : 'disabled');
    const [error, setError] = useState(null);
    const [lastSync, setLastSync] = useState(null);
    const [tripCount, setTripCount] = useState(null);
    const containerRef = useRef(null);
    const userRef = useRef(null);
    const sourceRef = useRef(null);
    const onSourceRef = useRef(onSource);
    useEffect(() => { onSourceRef.current = onSource; }, [onSource]);

    const sync = useCallback(async () => {
        const container = containerRef.current;
        if (!container || !userRef.current) return;
        setStatus('syncing');
        setError(null);
        try {
            const syncer = new PolarenCloudSync({ database: container.privateCloudDatabase, cache: cacheFor(userRef.current) });
            const { records } = await syncer.sync();
            const source = recordsToSource(records);
            sourceRef.current = source;
            setTripCount(source.data.length);
            setLastSync(Date.now());
            setStatus('ready');
            if (source.data.length) onSourceRef.current?.(source);
        } catch (e) {
            setError(e.message);
            setStatus('error');
        }
    }, []);

    // Wait for sign-in, sync, then wait for sign-out; loops for the life of the page
    useEffect(() => {
        if (!enabled || !ready) return undefined;
        let cancelled = false;
        const signedIn = async (user) => {
            if (cancelled) return;
            userRef.current = user;
            await sync();
            const container = containerRef.current;
            container.whenUserSignsOut().then(() => {
                if (cancelled) return;
                cacheFor(userRef.current).clear();
                userRef.current = null;
                sourceRef.current = null;
                setTripCount(null);
                setLastSync(null);
                setStatus('signed-out');
                container.whenUserSignsIn().then(signedIn).catch(() => {});
            }).catch(() => {});
        };
        loadCloudKitContainer(cloudKitConfig)
            .then((container) => {
                containerRef.current = container;
                return container.setUpAuth();
            })
            .then((user) => {
                if (cancelled) return;
                if (user) { signedIn(user); return; }
                setStatus('signed-out');
                containerRef.current.whenUserSignsIn().then(signedIn).catch(() => {});
            })
            .catch((e) => {
                if (cancelled) return;
                setError(e?.message ?? 'Could not reach iCloud.');
                setStatus('error');
            });
        return () => { cancelled = true; };
    }, [enabled, ready, sync]);

    /** Re-render Apple's sign-in/out button into whichever ICloudConnect is mounted now. */
    const attachButtons = useCallback(() => {
        containerRef.current?.setUpAuth().catch(() => {});
    }, []);

    /** Hand the last synced trips over again (after "start over"). */
    const reopen = useCallback(() => {
        if (sourceRef.current?.data.length) onSourceRef.current?.(sourceRef.current);
    }, []);

    return { enabled, status, error, lastSync, tripCount, sync, reopen, attachButtons };
}
