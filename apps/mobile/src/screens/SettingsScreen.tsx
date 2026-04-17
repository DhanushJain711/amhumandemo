import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, Alert } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../../App';

type Props = NativeStackScreenProps<RootStackParamList, 'Settings'>;

/**
 * SettingsScreen — Account settings, re-verify, logout.
 *
 * TODO: Implement actual settings persistence
 * TODO: Implement logout (clear auth tokens)
 * TODO: Implement re-verification flow
 * TODO: Add notification preferences
 */
export function SettingsScreen({ navigation }: Props) {
    const handleLogout = () => {
        Alert.alert('Logout', 'Are you sure you want to logout?', [
            { text: 'Cancel', style: 'cancel' },
            {
                text: 'Logout',
                style: 'destructive',
                onPress: () => {
                    // TODO: Clear auth tokens and navigate to login
                },
            },
        ]);
    };

    const settingsItems = [
        { title: 'Notification Preferences', subtitle: 'Manage push notification settings', icon: '🔔' },
        { title: 'Privacy & Security', subtitle: 'Data handling and biometric storage', icon: '🔒' },
        { title: 'Re-Verify Identity', subtitle: 'Run the biometric test again', icon: '🔄' },
        { title: 'Connected Devices', subtitle: 'Manage trusted devices', icon: '📱' },
        { title: 'Help & Support', subtitle: 'Get help with your account', icon: '❓' },
        { title: 'About AmHuman', subtitle: 'Version 1.0.0', icon: 'ℹ️' },
    ];

    return (
        <ScrollView style={styles.container} contentContainerStyle={styles.content}>
            {/* Account Info */}
            <View style={styles.accountCard}>
                <Text style={styles.accountHandle}>
                    <Text style={styles.atSymbol}>@</Text>human_user
                </Text>
                <Text style={styles.accountEmail}>user@amhuman.org</Text>
            </View>

            {/* Settings Items */}
            {settingsItems.map((item) => (
                <TouchableOpacity key={item.title} style={styles.settingItem}>
                    <Text style={styles.settingIcon}>{item.icon}</Text>
                    <View style={styles.settingInfo}>
                        <Text style={styles.settingTitle}>{item.title}</Text>
                        <Text style={styles.settingSubtitle}>{item.subtitle}</Text>
                    </View>
                    <Text style={styles.chevron}>›</Text>
                </TouchableOpacity>
            ))}

            {/* Logout */}
            <TouchableOpacity style={styles.logoutButton} onPress={handleLogout}>
                <Text style={styles.logoutText}>Log Out</Text>
            </TouchableOpacity>
        </ScrollView>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: '#0a0a0a' },
    content: { padding: 20 },
    accountCard: {
        backgroundColor: '#111',
        borderRadius: 16,
        padding: 20,
        marginBottom: 24,
        borderWidth: 1,
        borderColor: '#222',
        alignItems: 'center',
    },
    accountHandle: { fontSize: 24, fontWeight: 'bold', color: '#fff' },
    atSymbol: { color: '#10b981' },
    accountEmail: { fontSize: 14, color: '#666', marginTop: 4 },
    settingItem: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: '#111',
        borderRadius: 12,
        padding: 16,
        marginBottom: 8,
        borderWidth: 1,
        borderColor: '#1a1a1a',
    },
    settingIcon: { fontSize: 22, marginRight: 12 },
    settingInfo: { flex: 1 },
    settingTitle: { fontSize: 16, fontWeight: '500', color: '#fff' },
    settingSubtitle: { fontSize: 13, color: '#666', marginTop: 2 },
    chevron: { fontSize: 22, color: '#444' },
    logoutButton: {
        marginTop: 24,
        paddingVertical: 16,
        borderRadius: 12,
        alignItems: 'center',
        borderWidth: 1,
        borderColor: 'rgba(239, 68, 68, 0.3)',
    },
    logoutText: { color: '#ef4444', fontSize: 16, fontWeight: 'bold' },
});
