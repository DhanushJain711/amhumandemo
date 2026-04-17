'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { IntegrationSlot } from '../_components/IntegrationSlot';

interface SensorData {
    timestamp: number;
    accel: { x: number; y: number; z: number };
    gyro: { alpha: number; beta: number; gamma: number };
}

export default function SensorsPanel(): React.JSX.Element {
    const [isActive, setIsActive] = useState(false);
    const [needsPermission, setNeedsPermission] = useState(false);
    const [isDesktop, setIsDesktop] = useState(false);
    const [accel, setAccel] = useState({ x: 0, y: 0, z: 0 });
    const [gyro, setGyro] = useState({ alpha: 0, beta: 0, gamma: 0 });
    const [eventRate, setEventRate] = useState(0);
    const [log, setLog] = useState<SensorData[]>([]);
    const [history, setHistory] = useState<SensorData[]>([]);

    const accelCanvasRef = useRef<HTMLCanvasElement>(null);
    const gyroCanvasRef = useRef<HTMLCanvasElement>(null);
    const eventCountRef = useRef(0);
    const rateIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

    // Detect desktop
    useEffect(() => {
        const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
        setIsDesktop(!isMobile);

        // Check if permission API is needed (iOS 13+)
        if (typeof (DeviceMotionEvent as unknown as { requestPermission?: () => Promise<string> }).requestPermission === 'function') {
            setNeedsPermission(true);
        }
    }, []);

    const handleMotion = useCallback((e: DeviceMotionEvent) => {
        eventCountRef.current++;
        const data: SensorData = {
            timestamp: Date.now(),
            accel: {
                x: e.accelerationIncludingGravity?.x ?? 0,
                y: e.accelerationIncludingGravity?.y ?? 0,
                z: e.accelerationIncludingGravity?.z ?? 0,
            },
            gyro: { alpha: 0, beta: 0, gamma: 0 },
        };
        setAccel(data.accel);
        setHistory((prev) => [...prev.slice(-200), data]);
        setLog((prev) => [...prev.slice(-49), data]);
    }, []);

    const handleOrientation = useCallback((e: DeviceOrientationEvent) => {
        const g = {
            alpha: e.alpha ?? 0,
            beta: e.beta ?? 0,
            gamma: e.gamma ?? 0,
        };
        setGyro(g);
        setHistory((prev) => {
            const last = prev[prev.length - 1];
            if (last) return [...prev.slice(0, -1), { ...last, gyro: g }];
            return prev;
        });
    }, []);

    const startSensors = useCallback(function startSensors() {
        window.addEventListener('devicemotion', handleMotion);
        window.addEventListener('deviceorientation', handleOrientation);
        setIsActive(true);

        rateIntervalRef.current = setInterval(() => {
            setEventRate(eventCountRef.current);
            eventCountRef.current = 0;
        }, 1000);
    }, [handleMotion, handleOrientation]);

    const requestPermission = useCallback(async () => {
        try {
            const requestFn = (DeviceMotionEvent as unknown as { requestPermission: () => Promise<string> }).requestPermission;
            const result = await requestFn();
            if (result === 'granted') {
                setNeedsPermission(false);
                startSensors();
            }
        } catch {
            // Permission denied
        }
    }, [startSensors]);

    const stopSensors = useCallback(() => {
        window.removeEventListener('devicemotion', handleMotion);
        window.removeEventListener('deviceorientation', handleOrientation);
        setIsActive(false);
        if (rateIntervalRef.current) clearInterval(rateIntervalRef.current);
        setEventRate(0);
    }, [handleMotion, handleOrientation]);

    // Draw charts
    useEffect(() => {
        if (!isActive) return;
        const interval = setInterval(() => {
            drawChart(accelCanvasRef.current, history, 'accel');
            drawChart(gyroCanvasRef.current, history, 'gyro');
        }, 100);
        return () => clearInterval(interval);
    }, [isActive, history]);

    // Cleanup
    useEffect(() => {
        return () => {
            window.removeEventListener('devicemotion', handleMotion);
            window.removeEventListener('deviceorientation', handleOrientation);
            if (rateIntervalRef.current) clearInterval(rateIntervalRef.current);
        };
    }, [handleMotion, handleOrientation]);

    const exportData = useCallback(() => {
        const json = JSON.stringify(history.slice(-500), null, 2);
        const blob = new Blob([json], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `sensor-data-${Date.now()}.json`;
        a.click();
        URL.revokeObjectURL(url);
    }, [history]);

    return (
        <div className="max-w-3xl mx-auto">
            <div className="mb-6">
                <h1 className="text-xl font-bold text-white mb-1">Sensors Panel</h1>
                <p className="text-sm text-gray-400">Accelerometer & gyroscope data for device attestation testing</p>
            </div>

            {isDesktop && (
                <div className="mb-4 p-4 rounded-xl bg-amber-500/10 border border-amber-500/20">
                    <p className="text-sm text-amber-400">
                        📱 Device sensors require a mobile device or DevTools mobile emulation. Open this page on your phone to see live data.
                    </p>
                </div>
            )}

            {/* Controls */}
            <div className="flex items-center gap-3 mb-4">
                {needsPermission ? (
                    <button onClick={requestPermission} className="px-4 py-2 rounded-lg text-sm font-medium bg-emerald-500/10 text-emerald-400 border border-emerald-500/30 hover:bg-emerald-500/20 transition-colors">
                        Grant Sensor Access
                    </button>
                ) : (
                    <button
                        onClick={isActive ? stopSensors : startSensors}
                        className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${isActive
                            ? 'bg-red-500/10 text-red-400 border border-red-500/30'
                            : 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/30'
                            }`}
                    >
                        {isActive ? 'Stop Sensors' : 'Start Sensors'}
                    </button>
                )}
                {history.length > 0 && (
                    <button onClick={exportData} className="px-3 py-2 rounded-lg text-xs font-medium bg-gray-800 text-gray-300 border border-gray-700 hover:bg-gray-700 transition-colors">
                        📥 Export JSON
                    </button>
                )}
                {isActive && (
                    <span className="text-xs text-gray-500 font-mono">{eventRate} events/s</span>
                )}
            </div>

            {/* Accelerometer */}
            <div className="grid md:grid-cols-2 gap-4 mb-4">
                <div className="rounded-xl bg-gray-900 border border-gray-800 p-4">
                    <h2 className="text-sm font-medium text-gray-400 mb-3">Accelerometer (m/s²)</h2>
                    <div className="grid grid-cols-3 gap-3 mb-3">
                        {(['x', 'y', 'z'] as const).map((axis) => (
                            <div key={axis} className="text-center">
                                <span className="text-xs text-gray-500 uppercase">{axis}</span>
                                <p className="text-lg font-mono text-white">{accel[axis].toFixed(2)}</p>
                            </div>
                        ))}
                    </div>
                    <canvas ref={accelCanvasRef} width={400} height={120} className="w-full rounded bg-gray-800/50" />
                </div>

                <div className="rounded-xl bg-gray-900 border border-gray-800 p-4">
                    <h2 className="text-sm font-medium text-gray-400 mb-3">Gyroscope (°)</h2>
                    <div className="grid grid-cols-3 gap-3 mb-3">
                        {(['alpha', 'beta', 'gamma'] as const).map((axis) => (
                            <div key={axis} className="text-center">
                                <span className="text-xs text-gray-500 uppercase">{axis}</span>
                                <p className="text-lg font-mono text-white">{gyro[axis].toFixed(1)}</p>
                            </div>
                        ))}
                    </div>
                    <canvas ref={gyroCanvasRef} width={400} height={120} className="w-full rounded bg-gray-800/50" />
                </div>
            </div>

            {/* Raw Data Log */}
            <div className="rounded-xl bg-gray-900 border border-gray-800 p-4 mb-4">
                <h2 className="text-sm font-medium text-gray-400 mb-2">Raw Data Log (last 50)</h2>
                <div className="h-48 overflow-y-auto font-mono text-xs text-gray-500 bg-[#080808] rounded-lg p-3 space-y-0.5">
                    {log.length === 0 ? (
                        <p className="text-gray-600">No sensor events yet...</p>
                    ) : (
                        log.map((entry, i) => (
                            <div key={i} className="whitespace-nowrap">
                                <span className="text-gray-600">{new Date(entry.timestamp).toISOString().slice(11, 23)}</span>{' '}
                                <span className="text-blue-400">acc</span>({entry.accel.x.toFixed(1)}, {entry.accel.y.toFixed(1)}, {entry.accel.z.toFixed(1)}){' '}
                                <span className="text-purple-400">gyro</span>({entry.gyro.alpha.toFixed(0)}, {entry.gyro.beta.toFixed(0)}, {entry.gyro.gamma.toFixed(0)})
                            </div>
                        ))
                    )}
                </div>
            </div>

            <IntegrationSlot />
        </div>
    );
}

function drawChart(
    canvas: HTMLCanvasElement | null,
    history: SensorData[],
    type: 'accel' | 'gyro',
) {
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const { width, height } = canvas;
    ctx.fillStyle = '#111';
    ctx.fillRect(0, 0, width, height);

    const data = history.slice(-100);
    if (data.length < 2) return;

    const colors = type === 'accel'
        ? ['#ef4444', '#22c55e', '#3b82f6'] // R, G, B for x, y, z
        : ['#f59e0b', '#8b5cf6', '#06b6d4']; // Amber, Purple, Cyan for alpha, beta, gamma

    const keys = type === 'accel'
        ? (['x', 'y', 'z'] as const)
        : (['alpha', 'beta', 'gamma'] as const);

    const maxVal = type === 'accel' ? 20 : 360;

    keys.forEach((key, ki) => {
        ctx.strokeStyle = colors[ki]!;
        ctx.lineWidth = 1.5;
        ctx.beginPath();

        data.forEach((d, i) => {
            const x = (i / (data.length - 1)) * width;
            const val = type === 'accel' ? d.accel[key as 'x' | 'y' | 'z'] : d.gyro[key as 'alpha' | 'beta' | 'gamma'];
            const y = height / 2 - (val / maxVal) * (height / 2);
            if (i === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
        });
        ctx.stroke();
    });
}
