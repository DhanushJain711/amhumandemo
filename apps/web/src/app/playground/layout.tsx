import { PlaygroundNav } from './_components/PlaygroundNav';

export default function PlaygroundLayout({ children }: { children: React.ReactNode }): React.JSX.Element {
    return (
        <div className="min-h-screen bg-[#0a0a0a]">
            <PlaygroundNav />
            <div className="flex pt-14">
                <main className="flex-1 md:ml-56 p-4 sm:p-6 pb-24 md:pb-6">
                    {children}
                </main>
            </div>
        </div>
    );
}
