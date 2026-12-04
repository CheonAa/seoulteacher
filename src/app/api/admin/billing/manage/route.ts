import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth/next';
import { authOptions } from '@/app/api/auth/[...nextauth]/route';
import { prisma } from '@/lib/prisma';
import { syncBillings } from '@/lib/billingSync';
import { toUtcNoonFromYmd } from '@/lib/attendanceDate';
import {
    calculateManualBaseCarryOver,
    computeEnrollmentBillingChain,
    syncMultipleStudentsDepositsAndBillings,
    syncStudentDepositsAndBillings
} from '@/lib/depositBillingSync';
import { checkServerMenuEditAccess } from '@/lib/menuConfigServer';

/**
 * POST: 지정한 연도/월에 대해 전체 수강생의 입금 내역 및 출결 회차를 월별 청구서(MonthlyBilling)와 일괄 동기화
 * 선택한 연월(year, month)에 모든 활성(ACTIVE) 수강생 행이 빠짐없이 생성되도록 보장합니다.
 */
export async function POST(req: Request) {
    try {
        const session = await getServerSession(authOptions);
        if (!session?.user?.email) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }
        const role = session.user.role;
        const canEdit = await checkServerMenuEditAccess('billing', role);
        if (!canEdit) {
            return NextResponse.json({ error: '수강료·회차 동기화 편집 권한이 없습니다. (보기 전용)' }, { status: 403 });
        }

        const body = await req.json().catch(() => ({}));
        const now = new Date();
        const year = Number(body.year) || now.getFullYear();
        const month = Number(body.month) || now.getMonth() + 1;
        const forceAllActive = body.forceAllActive !== undefined ? Boolean(body.forceAllActive) : true;

        const students = await prisma.student.findMany({
            select: {
                id: true,
                enrollments: {
                    where: { status: 'ACTIVE' },
                    select: {
                        id: true,
                        targetSessionsMonth: true,
                        carryOverSessions: true,
                        settlementBaseYear: true,
                        settlementBaseMonth: true,
                        manualBaseCarryOver: true
                    }
                }
            }
        });

        const activeStudentIds = students
            .filter((st) => st.enrollments.length > 0)
            .map((st) => st.id);

        if (activeStudentIds.length > 0) {
            await syncMultipleStudentsDepositsAndBillings(activeStudentIds, year, month);
        }

        if (forceAllActive) {
            const activeEnrollments = students.flatMap((s) => s.enrollments);
            const activeEnrollmentIds = activeEnrollments.map((e) => e.id);
            if (activeEnrollmentIds.length > 0) {
                const existingBillings = await prisma.monthlyBilling.findMany({
                    where: { enrollmentId: { in: activeEnrollmentIds } }
                });
                const byEnr = new Map<string, typeof existingBillings>();
                for (const b of existingBillings) {
                    const arr = byEnr.get(b.enrollmentId) || [];
                    arr.push(b);
                    byEnr.set(b.enrollmentId, arr);
                }

                const missingRows: {
                    enrollmentId: string;
                    year: number;
                    month: number;
                    targetSessions: number;
                    attendedSessions: number;
                    carryOverSessions: number;
                    paidAmount: number;
                    isPaid: boolean;
                }[] = [];

                for (const enr of activeEnrollments) {
                    const list = byEnr.get(enr.id) || [];
                    const hasTargetYm = list.some((b) => b.year === year && b.month === month);
                    if (!hasTargetYm) {
                        const prior = list.filter(
                            (b) => b.year < year || (b.year === year && b.month < month)
                        );
                        const chainInfo = computeEnrollmentBillingChain(enr, prior);
                        const leftover = chainInfo.currentRemainingSessions;
                        const target = leftover > 0 ? 0 : enr.targetSessionsMonth || 8;
                        missingRows.push({
                            enrollmentId: enr.id,
                            year,
                            month,
                            targetSessions: target,
                            attendedSessions: 0,
                            carryOverSessions: leftover + target,
                            paidAmount: 0,
                            isPaid: false
                        });
                    }
                }

                if (missingRows.length > 0) {
                    await prisma.monthlyBilling.createMany({ data: missingRows });
                }
            }
        }

        return NextResponse.json({
            message: `${year}년 ${month}월 기준 ${activeStudentIds.length}명 수강생의 월별 정산·청구·미납 및 잔여 회차 동기화가 완료되었습니다.`
        });
    } catch (error: any) {
        console.error('Billing Sync Manage POST Error:', error);
        return NextResponse.json(
            { error: error.message || '청구 및 회차 동기화 중 오류가 발생했습니다.' },
            { status: 500 }
        );
    }
}

/**
 * PATCH: 개별 청구/출결 회차 행 수정
 * - ADMIN & OWNER: 1회 단가, 목표 회차, 출석 회차, 납부 완료/미납 전환
 * - OWNER 전용: 시작일(startDate) 및 잔여 회차(remainingSessions) 직접 입력 반영
 */
export async function PATCH(req: Request) {
    try {
        const session = await getServerSession(authOptions);
        if (!session?.user?.email) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }
        const role = session.user.role;
        const canEdit = await checkServerMenuEditAccess('billing', role);
        if (!canEdit) {
            return NextResponse.json({ error: '수강료·청구 수정 권한이 없습니다. (보기 전용)' }, { status: 403 });
        }

        const body = await req.json();
        const {
            billingId,
            feePerSession,
            targetSessions,
            attendedSessions,
            isPaid,
            paidAmount,
            startDate,
            remainingSessions
        } = body;

        if (!billingId) {
            return NextResponse.json({ error: '청구 ID가 필요합니다.' }, { status: 400 });
        }

        if (
            role !== 'OWNER' &&
            (startDate !== undefined || remainingSessions !== undefined)
        ) {
            return NextResponse.json(
                { error: '시작일과 잔여 회차 직접 입력은 대표 원장(OWNER)만 가능합니다.' },
                { status: 403 }
            );
        }

        const billing = await prisma.monthlyBilling.findUnique({
            where: { id: billingId },
            include: { enrollment: true }
        });

        if (!billing) {
            return NextResponse.json({ error: '청구 내역을 찾을 수 없습니다.' }, { status: 404 });
        }

        // 대표 원장이 시작일 또는 잔여 회차를 직접 변경한 경우 Enrollment 기준점 업데이트 후 전체 월별 체인 재계산
        if (
            role === 'OWNER' &&
            (startDate !== undefined || remainingSessions !== undefined)
        ) {
            const enrollmentUpdate: any = {};
            if (feePerSession !== undefined && Number(feePerSession) > 0) {
                enrollmentUpdate.feePerSession = Math.round(Number(feePerSession));
            }
            if (startDate && /^\d{4}-\d{2}-\d{2}/.test(String(startDate).trim())) {
                enrollmentUpdate.startDate = toUtcNoonFromYmd(String(startDate).trim().slice(0, 10));
            }

            if (isPaid !== undefined) {
                const nextTarget =
                    targetSessions !== undefined
                        ? Math.max(0, Number(targetSessions))
                        : billing.targetSessions || billing.enrollment.targetSessionsMonth || 8;
                await prisma.monthlyBilling.update({
                    where: { id: billingId },
                    data: {
                        isPaid: Boolean(isPaid),
                        paidAt: isPaid ? billing.paidAt || new Date() : null,
                        targetSessions: nextTarget,
                        paidAmount: isPaid ? billing.paidAmount : 0
                    }
                });
            }

            if (
                remainingSessions !== undefined &&
                remainingSessions !== null &&
                remainingSessions !== '' &&
                !Number.isNaN(Number(remainingSessions))
            ) {
                const desiredRem = Math.round(Number(remainingSessions));
                const manualBase = await calculateManualBaseCarryOver(
                    billing.enrollmentId,
                    billing.year,
                    billing.month,
                    desiredRem
                );
                enrollmentUpdate.settlementBaseYear = billing.year;
                enrollmentUpdate.settlementBaseMonth = billing.month;
                enrollmentUpdate.manualBaseCarryOver = manualBase;
                enrollmentUpdate.carryOverSessions = Math.max(0, desiredRem);
            }

            if (Object.keys(enrollmentUpdate).length > 0) {
                await prisma.enrollment.update({
                    where: { id: billing.enrollmentId },
                    data: enrollmentUpdate
                });
            }

            const now = new Date();
            const syncEndYear = Math.max(now.getFullYear(), billing.year);
            const syncEndMonth =
                syncEndYear === billing.year
                    ? Math.max(now.getMonth() + 1, billing.month)
                    : now.getMonth() + 1;

            await syncStudentDepositsAndBillings(
                billing.enrollment.studentId,
                syncEndYear,
                syncEndMonth
            );

            return NextResponse.json({
                message: '시작일 및 잔여 회차가 반영되어 월별 정산이 갱신되었습니다.'
            });
        }

        await prisma.$transaction(async (tx) => {
            if (feePerSession !== undefined && Number(feePerSession) > 0) {
                await tx.enrollment.update({
                    where: { id: billing.enrollmentId },
                    data: { feePerSession: Math.round(Number(feePerSession)) }
                });
            }

            const prevBilling = await tx.monthlyBilling.findFirst({
                where: {
                    enrollmentId: billing.enrollmentId,
                    OR: [
                        { year: { lt: billing.year } },
                        { year: billing.year, month: { lt: billing.month } }
                    ]
                },
                orderBy: [{ year: 'desc' }, { month: 'desc' }]
            });
            const prevCarry =
                billing.enrollment.settlementBaseYear === billing.year &&
                billing.enrollment.settlementBaseMonth === billing.month &&
                billing.enrollment.manualBaseCarryOver !== null &&
                billing.enrollment.manualBaseCarryOver !== undefined
                    ? billing.enrollment.manualBaseCarryOver
                    : prevBilling
                    ? prevBilling.carryOverSessions
                    : billing.enrollment.carryOverSessions || 0;

            const nextTarget =
                targetSessions !== undefined
                    ? Math.max(0, Number(targetSessions))
                    : billing.targetSessions;
            const nextAttended =
                attendedSessions !== undefined
                    ? Math.max(0, Number(attendedSessions))
                    : billing.attendedSessions;
            const nextCarryOver = prevCarry + nextTarget - nextAttended;

            const updateBillingData: any = {
                targetSessions: nextTarget,
                attendedSessions: nextAttended,
                carryOverSessions: nextCarryOver
            };

            if (isPaid !== undefined) {
                updateBillingData.isPaid = Boolean(isPaid);
                updateBillingData.paidAt = isPaid ? billing.paidAt || new Date() : null;
                if (!isPaid) {
                    updateBillingData.paidAmount = 0;
                }
            }

            if (paidAmount !== undefined) {
                updateBillingData.paidAmount = Math.max(0, Number(paidAmount));
            }

            await tx.monthlyBilling.update({
                where: { id: billingId },
                data: updateBillingData
            });

            await syncBillings(tx, billing.enrollmentId, billing.year, billing.month);
        });

        const refreshed = await prisma.monthlyBilling.findUnique({
            where: { id: billingId },
            include: {
                enrollment: {
                    include: {
                        student: true,
                        instructor: { select: { id: true, name: true } }
                    }
                }
            }
        });

        return NextResponse.json({
            billing: refreshed,
            message: '청구 및 회차 정보가 저장되었습니다.'
        });
    } catch (error: any) {
        console.error('Billing Manage PATCH Error:', error);
        return NextResponse.json(
            { error: error.message || '저장 중 오류가 발생했습니다.' },
            { status: 500 }
        );
    }
}
