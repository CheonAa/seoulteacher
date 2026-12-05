import { getServerSession } from "next-auth/next";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import { prisma } from "@/lib/prisma";
import { extractDateYmd } from "@/lib/attendanceDate";
import { computeEnrollmentBillingChain } from "@/lib/depositBillingSync";
import { getServerMenuPermissions } from "@/lib/menuConfigServer";
import AttendanceRoster from "@/components/AttendanceRoster";
import AttendanceHeadcount from "@/components/AttendanceHeadcount";
import ManualHelpButton from "@/components/manual/ManualHelpButton";
import { redirect } from "next/navigation";
import Link from "next/link";

export const dynamic = "force-dynamic";

export default async function InstructorAttendancePage() {
    const session = await getServerSession(authOptions);

    if (!session?.user?.email) {
        redirect("/login");
    }

    const user = await prisma.user.findUnique({
        where: { email: session.user.email },
        select: { id: true, role: true }
    });

    if (!user || user.role !== "INSTRUCTOR") {
        redirect("/");
    }

    const { canEdit } = await getServerMenuPermissions("attendance", user.role);

    const [attendances, activeEnrollments] = await Promise.all([
        prisma.attendance.findMany({
            where: {
                enrollment: {
                    instructorId: user.id
                }
            },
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
            where: {
                instructorId: user.id,
                status: "ACTIVE"
            },
            include: {
                student: true,
                instructor: true
            }
        })
    ]);

    const enrollmentIds = [
        ...new Set([
            ...activeEnrollments.map((e) => e.id),
            ...attendances.map((a) => a.enrollmentId)
        ])
    ];

    const allBillings = await prisma.monthlyBilling.findMany({
        where: {
            enrollmentId: { in: enrollmentIds }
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
                        내 수업/출결 내역 · 잔여 회차 확인
                        <ManualHelpButton sectionId="attendance" label="도움말" />
                    </h1>
                    <p className="text-sm text-slate-500 mt-0.5">
                        수강생별 잔여 회차를 확인하고 날짜 칸을 클릭해 하루 단위 출결을 바로 체크할 수 있습니다.
                    </p>
                </div>
                {canEdit && (
                    <Link
                        href="/admin/attendance/new"
                        className="inline-flex items-center px-4 py-2 border border-transparent shadow-sm text-sm font-semibold rounded-md text-white bg-blue-600 hover:bg-blue-700 transition-colors"
                    >
                        일별 일괄 출결 체크
                    </Link>
                )}
            </div>

            <AttendanceHeadcount attendances={attendances as any} role="INSTRUCTOR" />
            <AttendanceRoster
                attendances={attendancesWithRemaining as any}
                enrollments={enrollmentsWithRemaining as any}
                role="INSTRUCTOR"
                currentUserId={user.id}
                canEdit={canEdit}
            />
        </div>
    );
}
