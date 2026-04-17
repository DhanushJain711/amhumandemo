import React from 'react';
import { QRCodeSVG } from 'qrcode.react';

export interface QRCodeProps {
    /** Handle to encode as URL (e.g., "human_user" → "https://amhuman.org/@human_user") */
    handle: string;
    /** Base URL for the handle page */
    baseUrl?: string;
    /** Size of the QR code in pixels */
    size?: number;
    /** Show the handle text below the QR code */
    showHandle?: boolean;
    className?: string;
}

export function QRCode({
    handle,
    baseUrl = 'https://amhuman.org',
    size = 200,
    showHandle = true,
    className = '',
}: QRCodeProps) {
    const url = `${baseUrl}/@${handle}`;

    return (
        <div className={`flex flex-col items-center gap-3 ${className}`}>
            <div className="bg-white p-4 rounded-2xl">
                <QRCodeSVG
                    value={url}
                    size={size}
                    level="H"
                    includeMargin={false}
                    bgColor="#ffffff"
                    fgColor="#000000"
                />
            </div>
            {showHandle && (
                <p className="text-sm text-gray-400">
                    <span className="text-emerald-400">@</span>
                    {handle}
                </p>
            )}
        </div>
    );
}
