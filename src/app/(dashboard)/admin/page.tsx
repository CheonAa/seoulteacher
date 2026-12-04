import RoleDynamicDashboard from "@/components/dashboard/RoleDynamicDashboard";

export const dynamic = "force-dynamic";

export default async function AdminDashboard() {
    return <RoleDynamicDashboard dashboardRole="ADMIN" />;
}
