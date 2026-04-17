import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../../App';

type Props = NativeStackScreenProps<RootStackParamList, 'Enrollment'>;

/**
 * EnrollmentScreen — Biometric enrollment flow (camera + mic + palm scan).
 *
 * TODO: Implement camera preview for face liveness
 * TODO: Implement microphone recording for voice biometrics
 * TODO: Implement palm scan using camera
 * TODO: Collect accelerometer/gyroscope data during enrollment
 * TODO: Send enrollment data to POST /api/biometric/enroll
 */
export function EnrollmentScreen({ navigation }: Props) {
    const steps = [
        {
            step: 1,
            title: 'Face Scan',
            description: 'Position your face within the frame and follow the on-screen prompts.',
            icon: '📷',
            status: 'pending' as const,
        },
        {
            step: 2,
            title: 'Voice Sample',
            description: 'Speak the phrase displayed on screen clearly into your microphone.',
            icon: '🎤',
            status: 'pending' as const,
        },
        {
            step: 3,
            title: 'Palm Scan',
            description: 'Hold your palm flat facing the camera about 6 inches away.',
            icon: '✋',
            status: 'pending' as const,
        },
    ];

    return (
        <ScrollView style={styles.container} contentContainerStyle={styles.content}>
            <Text style={styles.title}>Biometric Enrollment</Text>
            <Text style={styles.subtitle}>
                Complete all three biometric scans to verify your humanity.
            </Text>

            {steps.map((step) => (
                <View key={step.step} style={styles.stepCard}>
                    <View style={styles.stepHeader}>
                        <Text style={styles.stepIcon}>{step.icon}</Text>
                        <View style={styles.stepInfo}>
                            <Text style={styles.stepTitle}>
                                Step {step.step}: {step.title}
                            </Text>
                            <Text style={styles.stepDesc}>{step.description}</Text>
                        </View>
                    </View>
                    <TouchableOpacity style={styles.startButton}>
                        <Text style={styles.startButtonText}>Start</Text>
                    </TouchableOpacity>
                </View>
            ))}

            <Text style={styles.privacyNote}>
                🔒 Your biometric data is hashed on-device. Raw biometrics are never stored or transmitted.
            </Text>
        </ScrollView>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: '#0a0a0a' },
    content: { padding: 20 },
    title: { fontSize: 28, fontWeight: 'bold', color: '#fff', marginBottom: 8 },
    subtitle: { fontSize: 16, color: '#666', marginBottom: 24, lineHeight: 22 },
    stepCard: {
        backgroundColor: '#111',
        borderRadius: 16,
        padding: 20,
        marginBottom: 16,
        borderWidth: 1,
        borderColor: '#222',
    },
    stepHeader: { flexDirection: 'row', marginBottom: 16 },
    stepIcon: { fontSize: 32, marginRight: 12 },
    stepInfo: { flex: 1 },
    stepTitle: { fontSize: 18, fontWeight: 'bold', color: '#fff' },
    stepDesc: { fontSize: 14, color: '#888', marginTop: 4, lineHeight: 20 },
    startButton: {
        backgroundColor: '#10b981',
        borderRadius: 12,
        paddingVertical: 12,
        alignItems: 'center',
    },
    startButtonText: { color: '#fff', fontSize: 16, fontWeight: 'bold' },
    privacyNote: {
        fontSize: 13,
        color: '#555',
        textAlign: 'center',
        marginTop: 16,
        lineHeight: 20,
    },
});
