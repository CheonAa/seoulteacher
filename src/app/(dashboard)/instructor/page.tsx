import RoleDynamicDashboard from "@/components/dashboard/RoleDynamicDashboard";

export const dynamic = "force-dynamic";

export default async function InstructorDashboard() {
    return <RoleDynamicDashboard dashboardRole="INSTRUCTOR" />;
}
