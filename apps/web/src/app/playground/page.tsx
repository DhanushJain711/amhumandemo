'use client';

import React from 'react';
import Link from 'next/link';

const panels = [
    {
        href: '/playground/face',
        title: 'Face',
        icon: '👤',
        desc: 'Live camera feed for face liveness testing. Provides video stream, screenshot capture, and overlay canvas for landmark drawing.',
        permissions: ['Camera'],
    },
    {
        href: '/playground/voice',
        title: 'Voice',
        icon: '🗣️',
        desc: 'Microphone feed with real-time waveform visualizer. Includes audio recording and playback for voice API testing.',
        permissions: ['Microphone'],
    },
    {
        href: '/playground/palm',
        title: 'Palm',
        icon: '🖐️',
        desc: 'Camera feed with hand positioning guide overlay. Uses rear camera by default for palm vein pattern testing.',
        permissions: ['Camera'],
    },
    {
        href: '/playground/sensors',
        title: 'Sensors',
        icon: '📱',
        desc: 'Live accelerometer and gyroscope data with charts. Mobile-only — use a phone or DevTools emulation.',
        permissions: ['Motion Sensors'],
    },
    {
        href: '/playground/challenge',
        title: 'Challenge',
        icon: '🎲',
        desc: 'Generate randomized multi-modal biometric challenges. UX prototyping tool with countdown timer simulation.',
        permissions: [],
    },
];

export default function PlaygroundHub(): React.JSX.Element {
    return (
        <div className="max-w-4xl mx-auto">
            <div className="mb-8">
                <h1 className="text-2xl font-bold text-white mb-2">Biometric Playground</h1>
                <p className="text-gray-400 text-sm leading-relaxed max-w-2xl">
                    Raw access to camera, microphone, and device sensors for testing biometric APIs.
                    No data is processed or stored. Each panel provides media streams you can hook into — see{' '}
                    <code className="text-emerald-400/80 text-xs">_lib/README.md</code> for integration docs.
                </p>
            </div>

            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {panels.map((panel) => (
                    <Link
                        key={panel.href}
                        href={panel.href}
                        className="group p-5 rounded-xl bg-gray-900 border border-gray-800 hover:border-gray-700 transition-all hover:shadow-lg hover:shadow-black/20"
                    >
                        <div className="flex items-start justify-between mb-3">
                            <span className="text-3xl">{panel.icon}</span>
                            <svg className="w-4 h-4 text-gray-600 group-hover:text-gray-400 transition-colors" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                            </svg>
                        </div>
                        <h2 className="text-base font-semibold text-white mb-1.5">{panel.title}</h2>
                        <p className="text-xs text-gray-500 leading-relaxed mb-3">{panel.desc}</p>
                        {panel.permissions.length > 0 && (
                            <div className="flex gap-1.5 flex-wrap">
                                {panel.permissions.map((perm) => (
                                    <span key={perm} className="px-2 py-0.5 bg-gray-800 text-gray-400 text-xs rounded">
                                        {perm}
                                    </span>
                                ))}
                            </div>
                        )}
                    </Link>
                ))}
            </div>
        </div>
    );
}
