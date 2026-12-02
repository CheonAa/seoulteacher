import { getServerSession } from "next-auth/next";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import { prisma } from "@/lib/prisma";
import BillingClientTabs from "./BillingClientTabs";
import { BillingSessionItem } from "./BillingSessionStatusTable";

export default async function BillingPage() {
    const session = await getServerSession(authOptions);
    const role = session?.user?.role || "";
    const currentUserId = session?.user?.id || "";

    // 강사(INSTRUCTOR)에게 수강료 관리 메뉴 보기 권한이 부여된 경우 본인 담당 내역만 필터링 가능
    const isInstructorOnly = role === "INSTRUCTOR";

    const [rawBillings, rawDeposits, instructors, students] = await Promise.all([
        prisma.monthlyBilling.findMany({
            where: isInstructorOnly
                ? { enrollment: { instructorId: currentUserId } }
                : undefined,
            include: {
                enrollment: {
                    include: {
                        student: true,
                        instructor: { select: { id: true, name: true } },
                        attendances: {
                            where: { status: { in: ["PRESENT", "EXCUSED"] } },
                            orderBy: { date: "asc" }
                        }
                    }
                }
            },
            orderBy: [
                { year: "desc" },
                { month: "desc" },
                { isPaid: "asc" }
            ]
        }),
        prisma.depositRecord.findMany({
            where: isInstructorOnly ? { instructorId: currentUserId } : undefined,
            include: {
                instructor: { select: { id: true, name: true } },
                student: { select: { id: true, name: true } }
            },
            orderBy: [
                { depositDate: "desc" },
                { createdAt: "desc" }
            ]
        }),
        prisma.user.findMany({
            where: { role: "INSTRUCTOR" },
            select: { id: true, name: true },
            orderBy: { name: "asc" }
        }),
        prisma.student.findMany({
            select: { id: true, name: true },
            orderBy: { name: "asc" }
        })
    ]);

    // Enrollment별로 시간순 정렬하여 전월 이월(prevCarryOver) 계산
    const byEnrollment = new Map<string, typeof rawBillings>();
    for (const b of rawBillings) {
        const arr = byEnrollment.get(b.enrollmentId) || [];
        arr.push(b);
        byEnrollment.set(b.enrollmentId, arr);
    }

    const prevCarryMap = new Map<string, number>();
    for (const [, list] of byEnrollment) {
        const asc = [...list].sort((a, b) =>
            a.year !== b.year ? a.year - b.year : a.month - b.month
        );
        for (let i = 0; i < asc.length; i++) {
            const cur = asc[i];
            const prevCarry =
                i === 0
                    ? cur.enrollment.carryOverSessions || 0
                    : asc[i - 1].carryOverSessions;
            prevCarryMap.set(cur.id, prevCarry);
        }
    }

    const billings: BillingSessionItem[] = rawBillings.map((b) => {
        const monthAttDates = b.enrollment.attendances
            .filter((att) => {
                const d = new Date(att.date);
                return d.getFullYear() === b.year && d.getMonth() + 1 === b.month;
            })
            .map((att) => {
                const d = new Date(att.date);
                return `${String(d.getMonth() + 1).padStart(2, "0")}/${String(
                    d.getDate()
                ).padStart(2, "0")}`;
            });

        return {
            id: b.id,
            enrollmentId: b.enrollmentId,
            year: b.year,
            month: b.month,
            prevCarryOver: prevCarryMap.get(b.id) || 0,
            targetSessions: b.targetSessions,
            attendedSessions: b.attendedSessions,
            carryOverSessions: b.carryOverSessions,
            paidAmount: b.paidAmount || 0,
            isPaid: b.isPaid,
            paidAt: b.paidAt ? b.paidAt.toISOString() : null,
            attendanceDates: monthAttDates,
            student: {
                id: b.enrollment.student.id,
                name: b.enrollment.student.name,
                school: b.enrollment.student.school,
                grade: b.enrollment.student.grade
            },
            instructor: b.enrollment.instructor,
            subjectName: b.enrollment.subjectName,
            feePerSession: b.enrollment.feePerSession,
            targetSessionsMonth: b.enrollment.targetSessionsMonth,
            enrollmentStatus: b.enrollment.status
        };
    });

    const deposits = rawDeposits.map((d) => ({
        id: d.id,
        depositDate: d.depositDate.toISOString(),
        amount: d.amount,
        description: d.description,
        matchedStudentName: d.matchedStudentName,
        studentId: d.studentId,
        instructorId: d.instructorId,
        reconciliationStatus: d.reconciliationStatus,
        isManual: d.isManual || false,
        splitJson: d.splitJson || null,
        billingYear: d.billingYear || null,
        billingMonth: d.billingMonth || null,
        instructor: d.instructor,
        student: d.student
    }));

    return (
        <div className="space-y-6">
            <div className="flex items-center justify-between">
                <div>
                    <h1 className="text-2xl font-bold tracking-tight text-slate-900">
                        수강료 · 입금대사 및 출결 회차 관리
                    </h1>
                    <p className="text-sm text-slate-500 mt-1">
                        신한은행 입금 내역 업로드·매칭부터 청구·납부·미납 및 출결 연동 회차 확인까지 통합 관리합니다.
                    </p>
                </div>
            </div>

            <BillingClientTabs
                deposits={deposits}
                billings={billings}
                instructors={instructors}
                students={students}
                role={role}
            />
        </div>
    );
}
