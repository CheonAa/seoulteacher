import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth/next';
import { authOptions } from '@/app/api/auth/[...nextauth]/route';
import { prisma } from '@/lib/prisma';
import { getUtcDayBounds, normalizeToUtcNoon } from '@/lib/attendanceDate';
import { syncMultipleStudentsDepositsAndBillings } from '@/lib/depositBillingSync';
import { checkServerMenuEditAccess } from '@/lib/menuConfigServer';

type DayCheckItem = {
    enrollmentId: string;
    date: string; // YYYY-MM-DD
    status: string; // 'PRESENT' | 'ABSENT' | 'EXCUSED' | 'NONE'
};

export async function POST(req: Request) {
    try {
        const session = await getServerSession(authOptions);
        if (!session?.user?.email) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const role = session.user.role;
        const canEdit = await checkServerMenuEditAccess('attendance', role);
        if (!canEdit) {
            return NextResponse.json({ error: '출결 체크·편집 권한이 없습니다. (보기 전용)' }, { status: 403 });
        }

        const body = await req.json();
        const items: DayCheckItem[] = Array.isArray(body.items)
            ? body.items
            : body.enrollmentId && body.date
            ? [{ enrollmentId: body.enrollmentId, date: body.date, status: body.status || 'NONE' }]
            : [];

        if (items.length === 0) {
            return NextResponse.json({ error: '변경할 출결 항목이 없습니다.' }, { status: 400 });
        }

        const currentUser = await prisma.user.findUnique({
            where: { email: session.user.email },
            select: { id: true }
        });

        const enrollmentIds = [...new Set(items.map((i) => i.enrollmentId).filter(Boolean))];
        const enrollments = await prisma.enrollment.findMany({
            where: { id: { in: enrollmentIds } },
            select: { id: true, studentId: true, instructorId: true }
        });
        const enrollmentMap = new Map(enrollments.map((e) => [e.id, e]));

        for (const enr of enrollments) {
            if (role === 'INSTRUCTOR' && enr.instructorId !== currentUser?.id) {
                return NextResponse.json(
                    { error: '본인 담당 수업의 출결만 체크할 수 있습니다.' },
                    { status: 403 }
                );
            }
        }

        const affectedStudentIds = new Set<string>();
        const savedResults: {
            enrollmentId: string;
            ymd: string;
            status: string;
            attendance?: any;
        }[] = [];

        await prisma.$transaction(async (tx) => {
            for (const item of items) {
                const enr = enrollmentMap.get(item.enrollmentId);
                if (!enr) continue;

                affectedStudentIds.add(enr.studentId);
                const { ymd, date: normalizedDate } = normalizeToUtcNoon(item.date);
                const { start: dayStart, end: dayEnd } = getUtcDayBounds(ymd);

                await tx.attendance.deleteMany({
                    where: {
                        enrollmentId: enr.id,
                        date: { gte: dayStart, lte: dayEnd }
                    }
                });

                if (item.status && item.status !== 'NONE') {
                    const normalizedStatus = item.status === 'SICK' ? 'EXCUSED' : item.status;
                    const created = await tx.attendance.create({
                        data: {
                            enrollmentId: enr.id,
                            date: normalizedDate,
                            status: normalizedStatus,
                            method: 'MANUAL',
                            creatorId: currentUser?.id || null
                        }
                    });
                    savedResults.push({
                        enrollmentId: enr.id,
                        ymd,
                        status: normalizedStatus,
                        attendance: created
                    });
                } else {
                    savedResults.push({
                        enrollmentId: enr.id,
                        ymd,
                        status: 'NONE'
                    });
                }
            }
        });

        await syncMultipleStudentsDepositsAndBillings([...affectedStudentIds]);

        return NextResponse.json({
            success: true,
            results: savedResults
        });
    } catch (error: any) {
        console.error('Day-check attendance error:', error);
        return NextResponse.json(
            { error: error.message || '하루 단위 출결 저장 중 오류가 발생했습니다.' },
            { status: 500 }
        );
    }
}
