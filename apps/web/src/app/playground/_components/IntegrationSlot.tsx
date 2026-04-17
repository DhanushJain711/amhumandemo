'use client';

import React from 'react';

interface IntegrationSlotProps {
    title?: string;
    children?: React.ReactNode;
}

export function IntegrationSlot({ title = 'API Integration Output', children }: IntegrationSlotProps): React.JSX.Element {
    return (
        <div className="mt-6 rounded-xl border border-dashed border-gray-700 p-6">
            <h3 className="text-sm font-medium text-gray-400 mb-3">{title}</h3>
            {children ?? (
                <div className="text-center py-4">
                    <p className="text-sm text-gray-500">No API connected.</p>
                    <p className="text-xs text-gray-600 mt-1">
                        See <code className="text-gray-400">_lib/README.md</code> to add an integration.
                    </p>
                </div>
            )}
        </div>
    );
}
