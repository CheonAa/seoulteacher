import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth/next';
import { authOptions } from '@/app/api/auth/[...nextauth]/route';
import { prisma } from '@/lib/prisma';
import { extractDateYmd, toUtcNoonFromYmd } from '@/lib/attendanceDate';
import { checkServerMenuEditAccess } from '@/lib/menuConfigServer';
import {
    calculateManualBaseCarryOver,
    syncMultipleStudentsDepositsAndBillings
} from '@/lib/depositBillingSync';

type SettlementBaseInput = {
    enrollmentId: string;
    startDate?: string; // YYYY-MM-DD
    remainingSessions?: number | null;
    year?: number;
    month?: number;
    resetAuto?: boolean;
};

/**
 * POST: 수강생별 강의 시작일(startDate) 및 잔여 회차 기준 수동 설정/재시작 API
 * - 대표원장(OWNER): 모든 수강생 설정 가능
 * - 강사(INSTRUCTOR): 편집 권한이 활성화된 경우 본인 담당 수강 과목에 대해 강의 시작일·잔여 회차 수동 설정 가능
 */
export async function POST(req: Request) {
    try {
        const session = await getServerSession(authOptions);
        if (!session?.user?.email) {
            return NextResponse.json({ error: '로그인이 필요합니다.' }, { status: 401 });
        }

        const role = session.user.role;
        const isOwner = role === 'OWNER';
        const isInstructor = role === 'INSTRUCTOR';

        if (!isOwner && !isInstructor) {
            return NextResponse.json(
                { error: '대표원장 또는 담당 강사만 강의 시작일 및 잔여 회차를 설정할 수 있습니다.' },
                { status: 403 }
            );
        }

        if (isInstructor) {
            const [canEditStudents, canEditAttendance, canEditBilling] = await Promise.all([
                checkServerMenuEditAccess('students', role),
                checkServerMenuEditAccess('attendance', role),
                checkServerMenuEditAccess('billing', role)
            ]);
            if (!canEditStudents && !canEditAttendance && !canEditBilling) {
                return NextResponse.json(
                    { error: '현재 보기 전용 권한으로 설정되어 수정할 수 없습니다.' },
                    { status: 403 }
                );
            }
        }

        const currentUser = await prisma.user.findUnique({
            where: { email: session.user.email },
            select: { id: true }
        });

        const body = await req.json();
        const items: SettlementBaseInput[] = Array.isArray(body.items)
            ? body.items
            : body.enrollmentId
            ? [body]
            : [];

        if (items.length === 0) {
            return NextResponse.json({ error: '수정할 수강 정보가 없습니다.' }, { status: 400 });
        }

        const todayYmd = extractDateYmd(new Date());
        const affectedStudentIds = new Set<string>();
        let maxSyncYear = Number(todayYmd.slice(0, 4));
        let maxSyncMonth = Number(todayYmd.slice(5, 7));

        for (const item of items) {
            const enrollment = await prisma.enrollment.findUnique({
                where: { id: item.enrollmentId },
                select: { id: true, studentId: true, instructorId: true, startDate: true }
            });
            if (!enrollment) continue;

            if (isInstructor && enrollment.instructorId !== currentUser?.id) {
                return NextResponse.json(
                    { error: '본인이 담당하는 수강 과목의 시작일과 잔여 회차만 설정할 수 있습니다.' },
                    { status: 403 }
                );
            }

            affectedStudentIds.add(enrollment.studentId);

            const updateData: any = {};
            const normalizedStartYmd =
                item.startDate && /^\d{4}-\d{2}-\d{2}/.test(item.startDate.trim())
                    ? item.startDate.trim().slice(0, 10)
                    : enrollment.startDate
                    ? extractDateYmd(enrollment.startDate)
                    : todayYmd;

            if (item.startDate && /^\d{4}-\d{2}-\d{2}/.test(item.startDate.trim())) {
                updateData.startDate = toUtcNoonFromYmd(normalizedStartYmd);
            }

            if (item.resetAuto) {
                updateData.settlementBaseYear = null;
                updateData.settlementBaseMonth = null;
                updateData.manualBaseCarryOver = null;
            } else if (
                item.remainingSessions !== undefined &&
                item.remainingSessions !== null &&
                !Number.isNaN(Number(item.remainingSessions))
            ) {
                // 강의 시작일이 함께 전달된 경우 해당 시작일의 연·월을 정산 재시작 기준월로 사용
                const startY = Number(normalizedStartYmd.slice(0, 4));
                const startM = Number(normalizedStartYmd.slice(5, 7));
                const hasExplicitStartDate = Boolean(
                    item.startDate && /^\d{4}-\d{2}-\d{2}/.test(item.startDate.trim())
                );

                const targetYear = hasExplicitStartDate
                    ? startY
                    : Number(item.year) || startY;
                const targetMonth = hasExplicitStartDate
                    ? startM
                    : Number(item.month) || startM;
                const desiredRem = Math.round(Number(item.remainingSessions));

                const manualBase = await calculateManualBaseCarryOver(
                    enrollment.id,
                    targetYear,
                    targetMonth,
                    desiredRem,
                    hasExplicitStartDate ? normalizedStartYmd : null
                );

                updateData.settlementBaseYear = targetYear;
                updateData.settlementBaseMonth = targetMonth;
                updateData.manualBaseCarryOver = manualBase;
                updateData.carryOverSessions = Math.max(0, desiredRem);

                // 이전에 수동으로 0원 납부확인된 청구 행이 남아 새 잔여 회차에 중복 합산되는 것을 방지
                await prisma.monthlyBilling.deleteMany({
                    where: {
                        enrollmentId: enrollment.id,
                        paidAmount: 0,
                        OR: [
                            { year: { gt: targetYear } },
                            { year: targetYear, month: { gte: targetMonth } }
                        ]
                    }
                });

                if (
                    targetYear > maxSyncYear ||
                    (targetYear === maxSyncYear && targetMonth > maxSyncMonth)
                ) {
                    maxSyncYear = targetYear;
                    maxSyncMonth = targetMonth;
                }
            }

            if (Object.keys(updateData).length > 0) {
                await prisma.enrollment.update({
                    where: { id: enrollment.id },
                    data: updateData
                });
            }
        }

        if (affectedStudentIds.size > 0) {
            await syncMultipleStudentsDepositsAndBillings(
                Array.from(affectedStudentIds),
                maxSyncYear,
                maxSyncMonth
            );
        }

        return NextResponse.json({
            success: true,
            message: '강의 시작일 및 잔여 회차가 반영되어 해당 시작일부터 새롭게 계산됩니다.'
        });
    } catch (error: any) {
        console.error('Settlement Base Update Error:', error);
        return NextResponse.json(
            { error: error.message || '강의 시작일·잔여 회차 저장 중 오류가 발생했습니다.' },
            { status: 500 }
        );
    }
}
