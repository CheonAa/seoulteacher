import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth/next';
import { authOptions } from '@/app/api/auth/[...nextauth]/route';
import { prisma } from '@/lib/prisma';
import { toUtcNoonFromYmd } from '@/lib/attendanceDate';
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
 * POST: 대표 원장(OWNER) 전용 수강생별 시작일(startDate) 및 월별 정산 잔여 회차 기준 직접 설정/초기화 API
 */
export async function POST(req: Request) {
    try {
        const session = await getServerSession(authOptions);
        if (!session?.user?.email) {
            return NextResponse.json({ error: '로그인이 필요합니다.' }, { status: 401 });
        }

        if (session.user.role !== 'OWNER') {
            return NextResponse.json(
                { error: '대표 원장(OWNER)만 시작일 및 잔여 회차를 직접 설정할 수 있습니다.' },
                { status: 403 }
            );
        }

        const body = await req.json();
        const items: SettlementBaseInput[] = Array.isArray(body.items)
            ? body.items
            : body.enrollmentId
            ? [body]
            : [];

        if (items.length === 0) {
            return NextResponse.json({ error: '수정할 수강 정보가 없습니다.' }, { status: 400 });
        }

        const now = new Date();
        const affectedStudentIds = new Set<string>();
        let maxSyncYear = now.getFullYear();
        let maxSyncMonth = now.getMonth() + 1;

        for (const item of items) {
            const enrollment = await prisma.enrollment.findUnique({
                where: { id: item.enrollmentId },
                select: { id: true, studentId: true }
            });
            if (!enrollment) continue;

            affectedStudentIds.add(enrollment.studentId);

            const updateData: any = {};

            if (item.startDate && /^\d{4}-\d{2}-\d{2}/.test(item.startDate.trim())) {
                updateData.startDate = toUtcNoonFromYmd(item.startDate.trim().slice(0, 10));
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
                const targetYear = Number(item.year) || now.getFullYear();
                const targetMonth = Number(item.month) || now.getMonth() + 1;
                const desiredRem = Math.round(Number(item.remainingSessions));

                const manualBase = await calculateManualBaseCarryOver(
                    enrollment.id,
                    targetYear,
                    targetMonth,
                    desiredRem
                );

                updateData.settlementBaseYear = targetYear;
                updateData.settlementBaseMonth = targetMonth;
                updateData.manualBaseCarryOver = manualBase;
                updateData.carryOverSessions = Math.max(0, desiredRem);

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
            message: '시작일 및 잔여 회차 기준이 반영되어 월별 정산 내역이 갱신되었습니다.'
        });
    } catch (error: any) {
        console.error('Settlement Base Update Error:', error);
        return NextResponse.json(
            { error: error.message || '시작일·잔여 회차 저장 중 오류가 발생했습니다.' },
            { status: 500 }
        );
    }
}
