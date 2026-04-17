import React, { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../../App';

type Props = NativeStackScreenProps<RootStackParamList, 'VerificationPing'>;

/**
 * VerificationPingScreen — Approve/deny vendor verification requests.
 *
 * This is the core UX for the "Apple Pay-like" one-tap confirm experience.
 * Push notifications deep-link here when a vendor requests verification.
 *
 * TODO: Receive verification request data via deep link / push notification params
 * TODO: Show countdown timer (90 second TTL)
 * TODO: Trigger local biometric auth (Face ID / fingerprint) before approve
 * TODO: Send approval/denial to POST /api/verify/respond
 * TODO: Haptic feedback on approve/deny
 */
export function VerificationPingScreen({ navigation, route }: Props) {
    const [responding, setResponding] = useState(false);

    // TODO: Replace with real data from push notification / deep link
    const mockPing = {
        vendorName: 'TicketMaster',
        purpose: 'Taylor Swift Eras Tour — General Admission ticket purchase',
        handle: 'human_user',
        timeRemaining: 87,
    };

    const handleApprove = async () => {
        setResponding(true);
        // TODO: Trigger biometric auth → send approval to API
        // await LocalAuthentication.authenticateAsync()
        // await fetch(`${API_URL}/api/verify/respond`, { method: 'POST', body: { requestId, status: 'confirmed' } })
        setTimeout(() => {
            setResponding(false);
            navigation.goBack();
        }, 1500);
    };

    const handleDeny = () => {
        // TODO: Send denial to API
        navigation.goBack();
    };

    return (
        <View style={styles.container}>
            {/* Vendor Request Card */}
            <View style={styles.card}>
                <View style={styles.header}>
                    <View style={styles.infoBadge}>
                        <Text style={styles.infoBadgeText}>Verification Request</Text>
                    </View>
                    <Text style={styles.timer}>{mockPing.timeRemaining}s</Text>
                </View>

                <Text style={styles.vendorName}>{mockPing.vendorName}</Text>
                <Text style={styles.purpose}>{mockPing.purpose}</Text>

                <View style={styles.handleBox}>
                    <Text style={styles.handleLabel}>Verifying as</Text>
                    <Text style={styles.handleText}>
                        <Text style={styles.atSymbol}>@</Text>
                        {mockPing.handle}
                    </Text>
                </View>

                {/* Action Buttons */}
                <View style={styles.actions}>
                    <TouchableOpacity
                        style={[styles.button, styles.denyButton]}
                        onPress={handleDeny}
                        disabled={responding}
                    >
                        <Text style={styles.denyText}>Deny</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                        style={[styles.button, styles.approveButton]}
                        onPress={handleApprove}
                        disabled={responding}
                    >
                        <Text style={styles.approveText}>
                            {responding ? 'Verifying...' : 'Approve'}
                        </Text>
                    </TouchableOpacity>
                </View>
            </View>
        </View>
    );
}

const styles = StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: '#0a0a0a',
        justifyContent: 'center',
        padding: 20,
    },
    card: {
        backgroundColor: '#111',
        borderRadius: 24,
        padding: 24,
        borderWidth: 1,
        borderColor: '#222',
    },
    header: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: 20,
    },
    infoBadge: {
        backgroundColor: 'rgba(59, 130, 246, 0.1)',
        paddingHorizontal: 12,
        paddingVertical: 4,
        borderRadius: 20,
        borderWidth: 1,
        borderColor: 'rgba(59, 130, 246, 0.2)',
    },
    infoBadgeText: { color: '#3b82f6', fontSize: 13, fontWeight: '600' },
    timer: { color: '#666', fontSize: 14, fontFamily: 'monospace' },
    vendorName: { fontSize: 24, fontWeight: 'bold', color: '#fff', marginBottom: 4 },
    purpose: { fontSize: 16, color: '#888', marginBottom: 20, lineHeight: 22 },
    handleBox: {
        backgroundColor: '#1a1a1a',
        borderRadius: 12,
        padding: 16,
        marginBottom: 24,
    },
    handleLabel: { fontSize: 13, color: '#666', marginBottom: 4 },
    handleText: { fontSize: 20, fontWeight: 'bold', color: '#fff' },
    atSymbol: { color: '#10b981' },
    actions: { flexDirection: 'row', gap: 12 },
    button: {
        flex: 1,
        paddingVertical: 16,
        borderRadius: 16,
        alignItems: 'center',
    },
    denyButton: { backgroundColor: 'rgba(239, 68, 68, 0.1)', borderWidth: 1, borderColor: 'rgba(239, 68, 68, 0.3)' },
    approveButton: { backgroundColor: '#10b981' },
    denyText: { color: '#ef4444', fontSize: 16, fontWeight: 'bold' },
    approveText: { color: '#fff', fontSize: 16, fontWeight: 'bold' },
});
