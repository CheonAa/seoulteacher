import { getServerSession } from "next-auth/next";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import { prisma } from "@/lib/prisma";
import { extractDateYmd } from "@/lib/attendanceDate";
import { computeEnrollmentBillingChain } from "@/lib/depositBillingSync";
import { getServerMenuPermissions } from "@/lib/menuConfigServer";
import { Users } from "lucide-react";
import StudentTable from "./StudentTable";
import ManualHelpButton from "@/components/manual/ManualHelpButton";
import Link from "next/link";

export const dynamic = "force-dynamic";

export default async function AdminStudentsPage() {
    const session = await getServerSession(authOptions);
    if (!session?.user?.email) return null;

    const role = session.user.role;
    const { canEdit } = await getServerMenuPermissions("students", role);
    let studentWhereClause = {};
    let currentUserId = session.user.id;

    const currentUser = await prisma.user.findUnique({
        where: { email: session.user.email },
        select: { id: true }
    });
    if (currentUser) {
        currentUserId = currentUser.id;
    }

    if (role === "INSTRUCTOR" && currentUser) {
        studentWhereClause = {
            OR: [
                { creatorId: currentUser.id },
                {
                    enrollments: {
                        some: {
                            instructorId: currentUser.id
                        }
                    }
                }
            ]
        };
    }

    const rawStudents = await prisma.student.findMany({
        where: studentWhereClause,
        include: {
            enrollments: {
                include: {
                    instructor: {
                        select: { id: true, name: true }
                    },
                    monthlyBillings: true
                }
            }
        },
        orderBy: {
            name: "asc"
        }
    });

    const students = rawStudents.map((s) => {
        const visibleEnrollments =
            role === "INSTRUCTOR"
                ? s.enrollments.filter((e) => e.instructorId === currentUserId)
                : s.enrollments;

        return {
            ...s,
            englishName: s.englishName,
            shuttleStatus: s.shuttleStatus || "NOT_BOARDING",
            shuttleLocation: s.shuttleLocation,
            enrollmentStatus: (s as any).enrollmentStatus || "ENROLLED",
            enrollments: visibleEnrollments.map((e) => {
                const chainInfo = computeEnrollmentBillingChain(e, e.monthlyBillings);
                return {
                    id: e.id,
                    instructorId: e.instructorId,
                    subjectName: e.subjectName,
                    curriculum: e.curriculum || "KOREAN",
                    period: e.period || "SEMESTER",
                    gradeGroup: e.gradeGroup || "ELEM",
                    instructor: e.instructor,
                    feePerSession: e.feePerSession,
                    targetSessionsMonth: e.targetSessionsMonth,
                    depositorName: e.depositorName,
                    status: e.status,
                    startDate: e.startDate ? extractDateYmd(e.startDate) : null,
                    remainingSessions: chainInfo.currentRemainingSessions,
                    hasManualBaseline: chainInfo.hasManualBaseline
                };
            })
        };
    });

    const instructors = await prisma.user.findMany({
        where: {
            OR: [{ role: "INSTRUCTOR" }, { enrollments: { some: {} } }]
        },
        select: { id: true, name: true },
        orderBy: { name: "asc" }
    });

    return (
        <div className="space-y-6">
            <div className="flex items-center justify-between">
                <div>
                    <h1 className="text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
                        학생 관리
                        <ManualHelpButton sectionId="students" label="도움말" />
                    </h1>
                    <p className="text-sm text-slate-500 mt-0.5">
                        수강생별 과목·시작일 및 실시간 잔여 회차를 확인합니다.
                    </p>
                </div>
                {canEdit && (
                    <Link
                        href="/admin/students/new"
                        className="inline-flex items-center px-4 py-2 border border-transparent shadow-sm text-sm font-medium rounded-md text-white bg-blue-600 hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500 transition-colors"
                    >
                        신규 학생 등록
                    </Link>
                )}
            </div>

            <div className="bg-white shadow rounded-lg border border-slate-200 overflow-hidden flex flex-col">
                <div className="px-4 py-5 sm:px-6 border-b border-slate-200 flex flex-col sm:flex-row justify-between sm:items-center gap-4">
                    <h3 className="text-lg font-medium leading-6 text-slate-900 flex items-center gap-2">
                        <Users className="w-5 h-5 text-blue-600" />
                        총 학생 현황 ({students.length}명)
                    </h3>
                </div>

                <StudentTable
                    initialStudents={students as any}
                    instructors={instructors}
                    currentUserId={currentUserId}
                    currentUserRole={role}
                    canEdit={canEdit}
                />
            </div>
        </div>
    );
}
