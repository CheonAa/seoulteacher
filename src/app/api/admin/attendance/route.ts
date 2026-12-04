import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth/next';
import { authOptions } from '@/app/api/auth/[...nextauth]/route';
import { prisma } from '@/lib/prisma';
import { getUtcDayBounds, normalizeToUtcNoon } from '@/lib/attendanceDate';
import { syncMultipleStudentsDepositsAndBillings } from '@/lib/depositBillingSync';
import { checkServerMenuEditAccess } from '@/lib/menuConfigServer';

export async function POST(req: Request) {
    try {
        const session = await getServerSession(authOptions);
        if (!session?.user?.email) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const role = session.user.role;
        const canEdit = await checkServerMenuEditAccess('attendance', role);
        if (!canEdit) {
            return NextResponse.json({ error: '출결 입력·편집 권한이 없습니다. (보기 전용)' }, { status: 403 });
        }

        const body = await req.json();
        const rawDate = body.date;
        const records: { enrollmentId: string; status: string }[] = Array.isArray(body.records)
            ? body.records
            : body.enrollmentId && body.status !== undefined
            ? [{ enrollmentId: body.enrollmentId, status: body.status }]
            : [];

        if (!rawDate || records.length === 0) {
            return NextResponse.json({ error: '필수 항목이 누락되었습니다.' }, { status: 400 });
        }

        const currentUser = await prisma.user.findUnique({
            where: { email: session.user.email },
            select: { id: true }
        });

        const { ymd, date: normalizedDate } = normalizeToUtcNoon(rawDate);
        const { start: dayStart, end: dayEnd } = getUtcDayBounds(ymd);

        const enrollmentIds = [...new Set(records.map((r) => r.enrollmentId).filter(Boolean))];
        const enrollments = await prisma.enrollment.findMany({
            where: { id: { in: enrollmentIds } },
            select: { id: true, studentId: true, instructorId: true }
        });
        const enrollmentMap = new Map(enrollments.map((e) => [e.id, e]));

        for (const enr of enrollments) {
            if (role === 'INSTRUCTOR' && enr.instructorId !== currentUser?.id) {
                return NextResponse.json(
                    { error: '본인 담당 수강생의 출결만 입력할 수 있습니다.' },
                    { status: 403 }
                );
            }
        }

        const validEnrollmentIds: string[] = [];
        const affectedStudentIds = new Set<string>();
        const rowsToCreate: {
            enrollmentId: string;
            date: Date;
            status: string;
            method: string;
            creatorId: string | null;
        }[] = [];

        for (const rec of records) {
            const enr = enrollmentMap.get(rec.enrollmentId);
            if (!enr) continue;
            validEnrollmentIds.push(enr.id);
            affectedStudentIds.add(enr.studentId);

            if (rec.status && rec.status !== 'NONE') {
                rowsToCreate.push({
                    enrollmentId: enr.id,
                    date: normalizedDate,
                    status: rec.status === 'SICK' ? 'EXCUSED' : rec.status,
                    method: 'MANUAL',
                    creatorId: currentUser?.id || null
                });
            }
        }

        if (validEnrollmentIds.length > 0) {
            await prisma.$transaction(async (tx) => {
                // 하루 단위 1건 보장: 해당 날짜(YYYY-MM-DD)에 기존 기록이 있으면 교체
                await tx.attendance.deleteMany({
                    where: {
                        enrollmentId: { in: validEnrollmentIds },
                        date: { gte: dayStart, lte: dayEnd }
                    }
                });

                if (rowsToCreate.length > 0) {
                    await tx.attendance.createMany({
                        data: rowsToCreate
                    });
                }
            });

            await syncMultipleStudentsDepositsAndBillings([...affectedStudentIds]);
        }

        return NextResponse.json({ message: '하루 단위 출결 저장 완료', ymd });
    } catch (error: any) {
        console.error('Manual Attendance Error:', error);
        return NextResponse.json(
            { error: error.message || '출결 등록 중 오류가 발생했습니다.' },
            { status: 500 }
        );
    }
}
