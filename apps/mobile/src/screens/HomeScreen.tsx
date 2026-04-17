import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../../App';

type Props = NativeStackScreenProps<RootStackParamList, 'Home'>;

/**
 * HomeScreen — Dashboard showing handle + QR code.
 *
 * TODO: Fetch user data from API
 * TODO: Render actual QR code for handle URL
 * TODO: Register for push notifications
 */
export function HomeScreen({ navigation }: Props) {
    // TODO: Replace with real user data from API/auth state
    const mockUser = {
        handle: 'human_user',
        humanSince: '2026-02-25',
        isVerified: true,
    };

    return (
        <ScrollView style={styles.container} contentContainerStyle={styles.content}>
            {/* Handle Display */}
            <View style={styles.handleCard}>
                <Text style={styles.handleText}>
                    <Text style={styles.atSymbol}>@</Text>
                    {mockUser.handle}
                </Text>
                <View style={styles.badge}>
                    <Text style={styles.badgeText}>✓ Verified Human</Text>
                </View>
                <Text style={styles.sinceText}>Human since {mockUser.humanSince}</Text>
            </View>

            {/* QR Code Placeholder */}
            <View style={styles.qrCard}>
                <Text style={styles.cardTitle}>Your QR Code</Text>
                <View style={styles.qrPlaceholder}>
                    <Text style={styles.qrText}>QR Code</Text>
                    <Text style={styles.qrSubtext}>@{mockUser.handle}</Text>
                </View>
            </View>

            {/* Quick Actions */}
            <TouchableOpacity
                style={styles.actionButton}
                onPress={() => navigation.navigate('Enrollment')}
            >
                <Text style={styles.actionText}>🔄 Re-Verify Biometrics</Text>
            </TouchableOpacity>

            <TouchableOpacity
                style={styles.actionButton}
                onPress={() => navigation.navigate('Settings')}
            >
                <Text style={styles.actionText}>⚙️ Settings</Text>
            </TouchableOpacity>
        </ScrollView>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: '#0a0a0a' },
    content: { padding: 20 },
    handleCard: {
        backgroundColor: '#111',
        borderRadius: 20,
        padding: 24,
        alignItems: 'center',
        marginBottom: 20,
        borderWidth: 1,
        borderColor: '#222',
    },
    handleText: { fontSize: 32, fontWeight: 'bold', color: '#fff' },
    atSymbol: { color: '#10b981' },
    badge: {
        marginTop: 8,
        paddingHorizontal: 12,
        paddingVertical: 4,
        backgroundColor: 'rgba(16, 185, 129, 0.1)',
        borderRadius: 20,
        borderWidth: 1,
        borderColor: 'rgba(16, 185, 129, 0.2)',
    },
    badgeText: { color: '#10b981', fontSize: 14, fontWeight: '600' },
    sinceText: { color: '#666', marginTop: 8, fontSize: 14 },
    qrCard: {
        backgroundColor: '#111',
        borderRadius: 20,
        padding: 24,
        alignItems: 'center',
        marginBottom: 20,
        borderWidth: 1,
        borderColor: '#222',
    },
    cardTitle: { fontSize: 18, fontWeight: 'bold', color: '#fff', marginBottom: 16 },
    qrPlaceholder: {
        width: 200,
        height: 200,
        backgroundColor: '#fff',
        borderRadius: 16,
        justifyContent: 'center',
        alignItems: 'center',
    },
    qrText: { fontSize: 18, color: '#000', fontWeight: 'bold' },
    qrSubtext: { fontSize: 12, color: '#666', marginTop: 4 },
    actionButton: {
        backgroundColor: '#111',
        borderRadius: 16,
        padding: 16,
        marginBottom: 12,
        borderWidth: 1,
        borderColor: '#222',
    },
    actionText: { color: '#fff', fontSize: 16, fontWeight: '500' },
});
