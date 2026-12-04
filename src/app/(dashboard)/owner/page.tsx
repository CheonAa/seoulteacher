import RoleDynamicDashboard from "@/components/dashboard/RoleDynamicDashboard";

export const dynamic = "force-dynamic";

export default async function OwnerDashboard() {
    return <RoleDynamicDashboard dashboardRole="OWNER" />;
}
