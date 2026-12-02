import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth/next';
import { authOptions } from '@/app/api/auth/[...nextauth]/route';
import { prisma } from '@/lib/prisma';
import { syncBillings } from '@/lib/billingSync';
import { syncStudentDepositsAndBillings } from '@/lib/depositBillingSync';

/**
 * POST: 지정한 연도/월에 대해 전체 수강생의 입금 내역 및 출결 회차를 월별 청구서(MonthlyBilling)와 일괄 동기화
 */
export async function POST(req: Request) {
    try {
        const session = await getServerSession(authOptions);
        if (!session?.user?.email) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }
        const role = session.user.role;
        if (role !== 'OWNER' && role !== 'ADMIN') {
            return NextResponse.json({ error: '권한이 없습니다.' }, { status: 403 });
        }

        const body = await req.json().catch(() => ({}));
        const now = new Date();
        const year = Number(body.year) || now.getFullYear();
        const month = Number(body.month) || now.getMonth() + 1;
        const forceAllActive = Boolean(body.forceAllActive);

        const students = await prisma.student.findMany({
            select: { id: true, enrollments: { where: { status: 'ACTIVE' }, select: { id: true, targetSessionsMonth: true } } }
        });

        let syncedStudents = 0;
        for (const st of students) {
            if (st.enrollments.length === 0) continue;
            await syncStudentDepositsAndBillings(st.id, year, month);
            syncedStudents += 1;

            if (forceAllActive) {
                for (const enr of st.enrollments) {
                    const existing = await prisma.monthlyBilling.findFirst({
                        where: { enrollmentId: enr.id, year, month }
                    });
                    if (!existing) {
                        const prev = await prisma.monthlyBilling.findFirst({
                            where: {
                                enrollmentId: enr.id,
                                OR: [{ year: { lt: year } }, { year, month: { lt: month } }]
                            },
                            orderBy: [{ year: 'desc' }, { month: 'desc' }]
                        });
                        const leftover = prev ? prev.carryOverSessions : 0;
                        const target = leftover > 0 ? 0 : enr.targetSessionsMonth || 8;
                        await prisma.monthlyBilling.create({
                            data: {
                                enrollmentId: enr.id,
                                year,
                                month,
                                targetSessions: target,
                                attendedSessions: 0,
                                carryOverSessions: leftover + target,
                                paidAmount: 0,
                                isPaid: false
                            }
                        });
                    }
                }
            }
        }

        return NextResponse.json({
            message: `${year}년 ${month}월 기준 ${syncedStudents}명 학생의 입금·청구·미납 및 출결 회차 동기화가 완료되었습니다.`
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
 * PATCH: 개별 청구/출결 회차 행 수정 (1회 단가, 목표 회차, 출석 회차, 납부 완료/미납 전환)
 */
export async function PATCH(req: Request) {
    try {
        const session = await getServerSession(authOptions);
        if (!session?.user?.email) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }
        const role = session.user.role;
        if (role !== 'OWNER' && role !== 'ADMIN') {
            return NextResponse.json({ error: '권한이 없습니다.' }, { status: 403 });
        }

        const body = await req.json();
        const {
            billingId,
            feePerSession,
            targetSessions,
            attendedSessions,
            isPaid,
            paidAmount
        } = body;

        if (!billingId) {
            return NextResponse.json({ error: '청구 ID가 필요합니다.' }, { status: 400 });
        }

        const billing = await prisma.monthlyBilling.findUnique({
            where: { id: billingId },
            include: { enrollment: true }
        });

        if (!billing) {
            return NextResponse.json({ error: '청구 내역을 찾을 수 없습니다.' }, { status: 404 });
        }

        await prisma.$transaction(async (tx) => {
            if (feePerSession !== undefined && Number(feePerSession) > 0) {
                await tx.enrollment.update({
                    where: { id: billing.enrollmentId },
                    data: { feePerSession: Math.round(Number(feePerSession)) }
                });
            }

            // 이전 달 이월 잔여 확인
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
            const prevCarry = prevBilling ? prevBilling.carryOverSessions : (billing.enrollment.carryOverSessions || 0);

            const nextTarget =
                targetSessions !== undefined ? Math.max(0, Number(targetSessions)) : billing.targetSessions;
            const nextAttended =
                attendedSessions !== undefined ? Math.max(0, Number(attendedSessions)) : billing.attendedSessions;
            const nextCarryOver = prevCarry + nextTarget - nextAttended;

            const updateBillingData: any = {
                targetSessions: nextTarget,
                attendedSessions: nextAttended,
                carryOverSessions: nextCarryOver
            };

            if (isPaid !== undefined) {
                updateBillingData.isPaid = Boolean(isPaid);
                updateBillingData.paidAt = isPaid ? billing.paidAt || new Date() : null;
                if (isPaid && paidAmount === undefined && billing.paidAmount === 0) {
                    const unitFee =
                        feePerSession !== undefined
                            ? Math.round(Number(feePerSession))
                            : billing.enrollment.feePerSession;
                    updateBillingData.paidAmount = unitFee * nextTarget;
                } else if (!isPaid) {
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

        return NextResponse.json({ billing: refreshed, message: '청구 및 회차 정보가 저장되었습니다.' });
    } catch (error: any) {
        console.error('Billing Manage PATCH Error:', error);
        return NextResponse.json(
            { error: error.message || '저장 중 오류가 발생했습니다.' },
            { status: 500 }
        );
    }
}
