import { getServerSession } from "next-auth/next";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import { prisma } from "@/lib/prisma";
import { extractDateYmd } from "@/lib/attendanceDate";
import { computeEnrollmentBillingChain } from "@/lib/depositBillingSync";
import { getServerMenuPermissions } from "@/lib/menuConfigServer";
import BillingClientTabs from "./BillingClientTabs";
import { BillingSessionItem } from "./BillingSessionStatusTable";
import { EnrollmentBaselineItem } from "./SettlementBaselineTable";
import ManualHelpButton from "@/components/manual/ManualHelpButton";

export const dynamic = "force-dynamic";

export default async function BillingPage() {
    const session = await getServerSession(authOptions);
    const role = session?.user?.role || "";
    const currentUserId = session?.user?.id || "";
    const { canEdit } = await getServerMenuPermissions("billing", role);

    const isInstructorOnly = role === "INSTRUCTOR";
    const now = new Date();
    const curYm = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;

    const [rawEnrollments, rawDeposits, instructors, students] = await Promise.all([
        prisma.enrollment.findMany({
            where: isInstructorOnly ? { instructorId: currentUserId } : undefined,
            include: {
                student: true,
                instructor: { select: { id: true, name: true } },
                attendances: {
                    where: { status: { in: ["PRESENT", "EXCUSED"] } },
                    orderBy: { date: "asc" }
                },
                monthlyBillings: {
                    orderBy: [{ year: "desc" }, { month: "desc" }]
                }
            },
            orderBy: {
                student: { name: "asc" }
            }
        }),
        prisma.depositRecord.findMany({
            where: isInstructorOnly ? { instructorId: currentUserId } : undefined,
            include: {
                instructor: { select: { id: true, name: true } },
                student: { select: { id: true, name: true } }
            },
            orderBy: [{ depositDate: "desc" }, { createdAt: "desc" }]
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

    const billings: BillingSessionItem[] = [];
    const enrollmentBaselines: EnrollmentBaselineItem[] = [];

    for (const enr of rawEnrollments) {
        const chainInfo = computeEnrollmentBillingChain(enr, enr.monthlyBillings);
        const startDateStr = enr.startDate ? extractDateYmd(enr.startDate) : "";

        // 월별 출석일자 그룹화 (하루 단위 중복 제거)
        const attDatesByYm = new Map<string, string[]>();
        const seenDaySet = new Set<string>();
        for (const att of enr.attendances) {
            const ymd = extractDateYmd(att.date);
            if (seenDaySet.has(ymd)) continue;
            seenDaySet.add(ymd);
            const ym = ymd.slice(0, 7);
            const mmdd = `${ymd.slice(5, 7)}/${ymd.slice(8, 10)}`;
            const arr = attDatesByYm.get(ym) || [];
            arr.push(mmdd);
            attDatesByYm.set(ym, arr);
        }

        if (enr.status === "ACTIVE") {
            enrollmentBaselines.push({
                enrollmentId: enr.id,
                studentId: enr.student.id,
                studentName: enr.student.name,
                school: enr.student.school,
                grade: enr.student.grade,
                instructorId: enr.instructor.id,
                instructorName: enr.instructor.name,
                subjectName: enr.subjectName,
                feePerSession: enr.feePerSession,
                targetSessionsMonth: enr.targetSessionsMonth,
                startDate: startDateStr,
                currentRemainingSessions: chainInfo.currentRemainingSessions,
                currentMonthAttended: (attDatesByYm.get(curYm) || []).length,
                hasManualBaseline: chainInfo.hasManualBaseline,
                settlementBaseYear: enr.settlementBaseYear ?? null,
                settlementBaseMonth: enr.settlementBaseMonth ?? null
            });
        }

        for (const b of enr.monthlyBillings) {
            const chainItem = chainInfo.byBillingId.get(b.id);
            const ym = `${b.year}-${String(b.month).padStart(2, "0")}`;

            billings.push({
                id: b.id,
                enrollmentId: enr.id,
                year: b.year,
                month: b.month,
                prevCarryOver: chainItem ? chainItem.prevCarryOver : 0,
                targetSessions: b.targetSessions,
                attendedSessions: b.attendedSessions,
                carryOverSessions: b.carryOverSessions,
                effectiveRemaining: chainItem
                    ? chainItem.effectiveRemaining
                    : b.carryOverSessions,
                paidAmount: b.paidAmount || 0,
                isPaid: b.isPaid,
                paidAt: b.paidAt ? b.paidAt.toISOString() : null,
                startDate: startDateStr,
                hasManualBaseline: chainInfo.hasManualBaseline,
                attendanceDates: attDatesByYm.get(ym) || [],
                student: {
                    id: enr.student.id,
                    name: enr.student.name,
                    school: enr.student.school,
                    grade: enr.student.grade
                },
                instructor: enr.instructor,
                subjectName: enr.subjectName,
                feePerSession: enr.feePerSession,
                targetSessionsMonth: enr.targetSessionsMonth,
                enrollmentStatus: enr.status
            });
        }
    }

    billings.sort((a, b) => {
        if (a.year !== b.year) return b.year - a.year;
        if (a.month !== b.month) return b.month - a.month;
        if (a.isPaid !== b.isPaid) return a.isPaid ? 1 : -1;
        return a.student.name.localeCompare(b.student.name, "ko");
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
                    <h1 className="text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
                        수강료 · 입금대사 및 월별 잔여 회차 정산
                        <ManualHelpButton sectionId="billing" label="도움말" />
                    </h1>
                    <p className="text-sm text-slate-500 mt-1">
                        월별 정산을 위한 시작일·잔여 회차 기준 설정(대표 원장) 및 신한은행 입금 대사·출결 회차 확인을 통합 관리합니다.
                    </p>
                </div>
            </div>

            <BillingClientTabs
                deposits={deposits}
                billings={billings}
                enrollmentBaselines={enrollmentBaselines}
                instructors={instructors}
                students={students}
                role={role}
                canEdit={canEdit}
            />
        </div>
    );
}
