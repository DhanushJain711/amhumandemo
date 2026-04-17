import { DashboardShell } from './_components/DashboardShell';

export default function DashboardLayout({ children }: { children: React.ReactNode }): React.JSX.Element {
    return <DashboardShell>{children}</DashboardShell>;
}
