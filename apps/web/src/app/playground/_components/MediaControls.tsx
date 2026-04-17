'use client';

import React from 'react';

interface MediaControlsProps {
    isActive: boolean;
    onToggle: () => void;
    devices: MediaDeviceInfo[];
    selectedDeviceId: string | null;
    onDeviceChange: (deviceId: string) => void;
    startLabel?: string;
    stopLabel?: string;
}

export function MediaControls({
    isActive,
    onToggle,
    devices,
    selectedDeviceId,
    onDeviceChange,
    startLabel = 'Start',
    stopLabel = 'Stop',
}: MediaControlsProps): React.JSX.Element {
    return (
        <div className="flex items-center gap-3">
            <button
                onClick={onToggle}
                className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${isActive
                        ? 'bg-red-500/10 text-red-400 border border-red-500/30 hover:bg-red-500/20'
                        : 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/30 hover:bg-emerald-500/20'
                    }`}
            >
                {isActive ? stopLabel : startLabel}
            </button>

            {devices.length > 1 && (
                <select
                    value={selectedDeviceId ?? ''}
                    onChange={(e) => onDeviceChange(e.target.value)}
                    className="bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-sm text-gray-300 focus:outline-none focus:border-emerald-500/50"
                >
                    {devices.map((device) => (
                        <option key={device.deviceId} value={device.deviceId}>
                            {device.label || `Device ${device.deviceId.slice(0, 8)}...`}
                        </option>
                    ))}
                </select>
            )}
        </div>
    );
}
