import { useEffect } from 'react';
import { Box, Button, Group, Loader, Text } from '@mantine/core';
import { IconCloud, IconRefresh, IconArrowRight } from '@tabler/icons-react';
import Eyebrow from '../ui/Eyebrow';
import { SIGN_IN_BUTTON_ID, SIGN_OUT_BUTTON_ID } from '../../services/icloud/CloudKitConfig';

const STATUS_TEXT = {
    loading: 'Connecting to iCloud…',
    'signed-out': 'Sign in with the Apple ID you use on your iPhone. Trips Polaren has synced to iCloud load here automatically, with no export needed.',
    syncing: 'Reading your trips from iCloud…',
};

/**
 * Sign in with Apple and pull Polaren's trips from iCloud. Apple renders its
 * own sign-in and sign-out buttons into the two placeholder elements; only
 * one ICloudConnect may be mounted at a time because those ids are global.
 */
function ICloudConnect({ icloud, onOpen, compact = false }) {
    const { status, error, lastSync, tripCount, sync, attachButtons } = icloud;

    useEffect(() => { attachButtons(); }, [attachButtons]);

    if (!icloud.enabled) return null;

    const ready = status === 'ready';
    return (
        <Box className="ps-card" p={compact ? 'sm' : 'md'} style={{ borderLeft: '3px solid var(--ps-accent)' }}>
            <Group gap={6}><IconCloud size={14} /><Eyebrow>Polaren · iCloud</Eyebrow></Group>
            {ready && (
                <>
                    <Text size="sm" fw={500} mt={4}>{tripCount ? `${tripCount.toLocaleString()} trips from Polaren` : 'No trips found yet'}</Text>
                    <Text size="xs" c="dimmed">
                        {tripCount ? `Synced ${new Date(lastSync).toLocaleTimeString()}. They merge with any exports you add.` : 'Open Polaren on your iPhone with iCloud sync on, let it load your trips, then sync again.'}
                    </Text>
                </>
            )}
            {STATUS_TEXT[status] && <Text size="sm" mt={4} c={status === 'signed-out' ? undefined : 'dimmed'}>{STATUS_TEXT[status]}</Text>}
            {status === 'error' && <Text size="sm" mt={4} c="red">{error}</Text>}
            <Group gap="sm" mt="sm" align="center">
                {/* Apple fills these; keep both mounted so sign-in and sign-out can swap */}
                <div id={SIGN_IN_BUTTON_ID} />
                <div id={SIGN_OUT_BUTTON_ID} />
                {(status === 'loading' || status === 'syncing') && <Loader size="xs" />}
                {(ready || status === 'error') && (
                    <Button size="xs" variant="default" leftSection={<IconRefresh size={14} />} onClick={sync}>Sync now</Button>
                )}
                {ready && tripCount > 0 && onOpen && (
                    <Button size="xs" leftSection={<IconArrowRight size={14} />} onClick={onOpen}>Open trips</Button>
                )}
            </Group>
        </Box>
    );
}

export default ICloudConnect;
