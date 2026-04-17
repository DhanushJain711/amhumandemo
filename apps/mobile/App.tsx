import React from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { StatusBar } from 'expo-status-bar';
import { HomeScreen } from './src/screens/HomeScreen';
import { EnrollmentScreen } from './src/screens/EnrollmentScreen';
import { VerificationPingScreen } from './src/screens/VerificationPingScreen';
import { SettingsScreen } from './src/screens/SettingsScreen';

export type RootStackParamList = {
    Home: undefined;
    Enrollment: undefined;
    VerificationPing: { requestId?: string };
    Settings: undefined;
};

const Stack = createNativeStackNavigator<RootStackParamList>();

export default function App() {
    return (
        <NavigationContainer>
            <StatusBar style="light" />
            <Stack.Navigator
                initialRouteName="Home"
                screenOptions={{
                    headerStyle: { backgroundColor: '#0a0a0a' },
                    headerTintColor: '#fff',
                    headerTitleStyle: { fontWeight: 'bold' },
                    contentStyle: { backgroundColor: '#0a0a0a' },
                }}
            >
                <Stack.Screen
                    name="Home"
                    component={HomeScreen}
                    options={{ title: 'AmHuman' }}
                />
                <Stack.Screen
                    name="Enrollment"
                    component={EnrollmentScreen}
                    options={{ title: 'Biometric Enrollment' }}
                />
                <Stack.Screen
                    name="VerificationPing"
                    component={VerificationPingScreen}
                    options={{ title: 'Verification Request' }}
                />
                <Stack.Screen
                    name="Settings"
                    component={SettingsScreen}
                    options={{ title: 'Settings' }}
                />
            </Stack.Navigator>
        </NavigationContainer>
    );
}
