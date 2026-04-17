import React from 'react';

export interface StepIndicatorProps {
    current: number;
    total: number;
    labels?: string[];
    className?: string;
}

export function StepIndicator({ current, total, labels, className = '' }: StepIndicatorProps) {
    return (
        <div className={`flex flex-wrap items-start justify-center gap-3 ${className}`}>
            {Array.from({ length: total }, (_, index) => {
                const stepNum = index + 1;
                const isActive = stepNum === current;
                const isComplete = stepNum < current;

                return (
                    <React.Fragment key={stepNum}>
                        <div className="flex min-w-[56px] flex-col items-center gap-2">
                            <div
                                className={`flex h-10 w-10 items-center justify-center rounded-full border text-sm font-semibold transition-all ${
                                    isComplete
                                        ? 'border-brand bg-brand text-white'
                                        : isActive
                                            ? 'border-brand/20 bg-brand/[0.08] text-brand ring-4 ring-brand/[0.08]'
                                            : 'border-[#E5E5E5] bg-white text-ink-muted'
                                }`}
                            >
                                {isComplete ? '✓' : String(stepNum).padStart(2, '0')}
                            </div>
                            {labels?.[index] && (
                                <span
                                    className={`text-center font-mono text-[10px] uppercase tracking-[0.18em] ${
                                        isActive || isComplete ? 'text-brand' : 'text-ink-muted'
                                    }`}
                                >
                                    {labels[index]}
                                </span>
                            )}
                        </div>
                        {index < total - 1 && (
                            <div
                                className={`mt-5 hidden h-px w-8 sm:block ${
                                    isComplete ? 'bg-brand/40' : 'bg-[#E5E5E5]'
                                }`}
                            />
                        )}
                    </React.Fragment>
                );
            })}
        </div>
    );
}
