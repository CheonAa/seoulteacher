import { getServerSession } from "next-auth/next";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import { prisma } from "@/lib/prisma";
import { extractDateYmd } from "@/lib/attendanceDate";
import { computeEnrollmentBillingChain } from "@/lib/depositBillingSync";
import { getServerMenuPermissions } from "@/lib/menuConfigServer";
import AttendanceRoster from "@/components/AttendanceRoster";
import AttendanceHeadcount from "@/components/AttendanceHeadcount";
import AttendanceExcelUploader from "@/components/AttendanceExcelUploader";
import ManualHelpButton from "@/components/manual/ManualHelpButton";
import Link from "next/link";

export const dynamic = "force-dynamic";

export default async function AdminAttendancePage() {
    const session = await getServerSession(authOptions);
    if (!session?.user?.email) return null;

    const role = session.user.role as "OWNER" | "ADMIN" | "INSTRUCTOR";
    const { canEdit } = await getServerMenuPermissions("attendance", role);
    let attendanceWhereClause: any = {};
    let enrollmentWhereClause: any = { status: "ACTIVE" };
    let currentUserId = session.user.id;

    const currentUser = await prisma.user.findUnique({
        where: { email: session.user.email },
        select: { id: true }
    });
    if (currentUser) {
        currentUserId = currentUser.id;
    }

    if (role === "INSTRUCTOR" && currentUser) {
        attendanceWhereClause = {
            enrollment: {
                instructorId: currentUser.id
            }
        };
        enrollmentWhereClause = {
            instructorId: currentUser.id,
            status: "ACTIVE"
        };
    }

    const [attendances, activeEnrollments, instructors] = await Promise.all([
        prisma.attendance.findMany({
            where: attendanceWhereClause,
            include: {
                enrollment: {
                    include: {
                        student: true,
                        instructor: true
                    }
                }
            },
            orderBy: { date: "asc" }
        }),
        prisma.enrollment.findMany({
            where: enrollmentWhereClause,
            include: {
                student: true,
                instructor: true
            }
        }),
        role === "OWNER"
            ? prisma.user.findMany({
                  where: { role: "INSTRUCTOR" },
                  select: { id: true, name: true },
                  orderBy: { name: "asc" }
              })
            : Promise.resolve([])
    ]);

    const allEnrollmentIds = [
        ...new Set([
            ...activeEnrollments.map((e) => e.id),
            ...attendances.map((a) => a.enrollmentId)
        ])
    ];

    const allBillings = await prisma.monthlyBilling.findMany({
        where: {
            enrollmentId: { in: allEnrollmentIds }
        },
        orderBy: [{ year: "asc" }, { month: "asc" }]
    });

    const billingsByEnr = new Map<string, typeof allBillings>();
    for (const b of allBillings) {
        const arr = billingsByEnr.get(b.enrollmentId) || [];
        arr.push(b);
        billingsByEnr.set(b.enrollmentId, arr);
    }

    const enrichEnrollment = (enr: any) => {
        const chainInfo = computeEnrollmentBillingChain(
            enr,
            billingsByEnr.get(enr.id) || []
        );
        return {
            ...enr,
            startDateStr: enr.startDate ? extractDateYmd(enr.startDate) : "",
            remainingSessions: chainInfo.currentRemainingSessions,
            attendedSessions: chainInfo.latestAttendedSessions,
            targetSessions: chainInfo.latestTargetSessions
        };
    };

    const enrollmentsWithRemaining = activeEnrollments.map(enrichEnrollment);
    const attendancesWithRemaining = attendances.map((att) => ({
        ...att,
        enrollment: enrichEnrollment(att.enrollment)
    }));

    return (
        <div className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                    <h1 className="text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
                        출결 대시보드 (일별 체크 · 잔여 회차)
                        <ManualHelpButton sectionId="attendance" label="도움말" />
                    </h1>
                    <p className="text-sm text-slate-500 mt-0.5">
                        하루 단위로 학생별 출결을 체크하고 실시간 잔여 회차를 확인합니다.
                    </p>
                </div>
                {canEdit && (
                    <div className="flex flex-wrap items-center gap-2">
                        {role === "OWNER" && (
                            <AttendanceExcelUploader instructors={instructors} />
                        )}
                        <Link
                            href="/admin/attendance/new"
                            className="inline-flex items-center px-4 py-2 border border-transparent shadow-sm text-sm font-semibold rounded-md text-white bg-blue-600 hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500 transition-colors"
                        >
                            일별 일괄 출결 체크
                        </Link>
                    </div>
                )}
            </div>

            <AttendanceHeadcount attendances={attendances as any} role={role} />
            <AttendanceRoster
                attendances={attendancesWithRemaining as any}
                enrollments={enrollmentsWithRemaining as any}
                role={role}
                currentUserId={currentUserId}
                canEdit={canEdit}
            />
        </div>
    );
}
