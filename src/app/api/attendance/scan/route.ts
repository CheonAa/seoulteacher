import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getUtcDayBounds, normalizeToUtcNoon } from '@/lib/attendanceDate';
import { syncStudentDepositsAndBillings } from '@/lib/depositBillingSync';

export async function POST(req: Request) {
    try {
        const { qrToken } = await req.json();
        if (!qrToken) return NextResponse.json({ error: 'QR Token is required' }, { status: 400 });

        const student = await prisma.student.findUnique({
            where: { qrToken },
            include: {
                enrollments: true,
            }
        });

        if (!student) return NextResponse.json({ error: '유효하지 않은 QR 코드입니다.' }, { status: 404 });

        const activeEnrollments = student.enrollments.filter((e: any) => e.status === 'ACTIVE');
        if (activeEnrollments.length === 0) return NextResponse.json({ error: '활성화된 수강 과목이 없습니다.' }, { status: 400 });

        const { ymd, date: todayUtcNoon, year: currentYear, month: currentMonth } = normalizeToUtcNoon(new Date());
        const { start: dayStart, end: dayEnd } = getUtcDayBounds(ymd);

        const enrollment = activeEnrollments[0];

        const existing = await prisma.attendance.findFirst({
            where: {
                enrollmentId: enrollment.id,
                date: {
                    gte: dayStart,
                    lte: dayEnd
                },
                status: {
                    in: ['PRESENT', 'EXCUSED']
                }
            }
        });

        if (existing) {
            return NextResponse.json({ message: '오늘은 이미 출석 처리되었습니다.', student }, { status: 200 });
        }

        await prisma.$transaction(async (tx) => {
            await tx.attendance.deleteMany({
                where: {
                    enrollmentId: enrollment.id,
                    date: { gte: dayStart, lte: dayEnd }
                }
            });

            await tx.attendance.create({
                data: {
                    enrollmentId: enrollment.id,
                    date: todayUtcNoon,
                    method: 'QR_SCAN',
                    status: 'PRESENT',
                }
            });
        });

        await syncStudentDepositsAndBillings(student.id);

        const billing = await prisma.monthlyBilling.findFirst({
            where: {
                enrollmentId: enrollment.id,
                year: currentYear,
                month: currentMonth
            }
        });

        const attended = billing?.attendedSessions ?? 1;
        const target = billing?.targetSessions ?? enrollment.targetSessionsMonth ?? 8;
        const isLastSession = target > 0 && attended >= target;

        return NextResponse.json({
            message: `${student.name} 학생 출석이 완료되었습니다! (이번 달 ${attended}회 / 목표 ${target}회)${isLastSession ? ' - 목표 횟수에 도달했습니다!' : ''}`,
            student,
            billing
        });
    } catch (error) {
        console.error('QR Scan Error:', error);
        return NextResponse.json({ error: '서버 오류가 발생했습니다.' }, { status: 500 });
    }
}
