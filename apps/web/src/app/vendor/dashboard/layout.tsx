import { VendorShell } from './_components/VendorShell';

export default function VendorDashboardLayout({ children }: { children: React.ReactNode }): React.JSX.Element {
    return <VendorShell>{children}</VendorShell>;
}
