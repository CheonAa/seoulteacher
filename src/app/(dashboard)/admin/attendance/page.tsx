import { getServerSession } from "next-auth/next";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import { prisma } from "@/lib/prisma";
import AttendanceRoster from "@/components/AttendanceRoster";
import AttendanceHeadcount from "@/components/AttendanceHeadcount";
import AttendanceExcelUploader from "@/components/AttendanceExcelUploader";
import Link from "next/link";

export default async function AdminAttendancePage() {
    const session = await getServerSession(authOptions);
    if (!session?.user?.email) return null;

    const role = session.user.role as "OWNER" | "ADMIN" | "INSTRUCTOR";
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
        orderBy: [{ year: "desc" }, { month: "desc" }]
    });

    const latestBillingsMap = new Map();
    for (const b of allBillings) {
        if (!latestBillingsMap.has(b.enrollmentId)) {
            latestBillingsMap.set(b.enrollmentId, b);
        }
    }

    const enrichEnrollment = (enr: any) => {
        const billing = latestBillingsMap.get(enr.id);
        return {
            ...enr,
            remainingSessions: billing ? billing.carryOverSessions : 999,
            attendedSessions: billing ? billing.attendedSessions : 0,
            targetSessions: billing ? billing.carryOverSessions + billing.attendedSessions : 0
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
                    <h1 className="text-2xl font-bold tracking-tight text-slate-900">
                        출결 대시보드 (일별 체크)
                    </h1>
                    <p className="text-sm text-slate-500 mt-0.5">
                        하루 단위로 학생별 출결을 체크하고 월별 수강 회차와 자동 연동합니다.
                    </p>
                </div>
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
            </div>

            <AttendanceHeadcount attendances={attendances as any} role={role} />
            <AttendanceRoster
                attendances={attendancesWithRemaining as any}
                enrollments={enrollmentsWithRemaining as any}
                role={role}
                currentUserId={currentUserId}
            />
        </div>
    );
}
