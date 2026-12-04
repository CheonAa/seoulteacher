import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth/next';
import { authOptions } from '@/app/api/auth/[...nextauth]/route';
import { prisma } from '@/lib/prisma';
import { getUtcDayBounds, normalizeToUtcNoon } from '@/lib/attendanceDate';
import { syncStudentDepositsAndBillings } from '@/lib/depositBillingSync';
import { checkServerMenuEditAccess } from '@/lib/menuConfigServer';

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
    try {
        const { id } = await params;
        const session = await getServerSession(authOptions);
        if (!session?.user?.email) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const attendance = await prisma.attendance.findUnique({
            where: { id },
            include: {
                enrollment: {
                    include: {
                        student: { select: { name: true } },
                        instructor: { select: { name: true } }
                    }
                }
            }
        });

        if (!attendance) {
            return NextResponse.json({ error: '출결 기록을 찾을 수 없습니다.' }, { status: 404 });
        }

        return NextResponse.json(attendance);
    } catch (error) {
        console.error('Get Attendance Error:', error);
        return NextResponse.json({ error: '데이터 조회 중 오류가 발생했습니다.' }, { status: 500 });
    }
}

export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
    try {
        const { id } = await params;
        const session = await getServerSession(authOptions);
        if (!session?.user?.email) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const body = await req.json();
        const { enrollmentId, date, status } = body;

        if (!enrollmentId || !date || !status) {
            return NextResponse.json({ error: '필수 항목을 모두 입력해주세요.' }, { status: 400 });
        }

        const existingAttendance = await prisma.attendance.findUnique({
            where: { id },
            include: { enrollment: true }
        });

        if (!existingAttendance) {
            return NextResponse.json({ error: '출결 기록을 찾을 수 없습니다.' }, { status: 404 });
        }

        const currentUser = await prisma.user.findUnique({
            where: { email: session.user.email },
            select: { id: true }
        });

        const role = session.user.role;
        const canEdit = await checkServerMenuEditAccess('attendance', role);
        const isAllowed =
            canEdit &&
            (role === 'OWNER' ||
                role === 'ADMIN' ||
                existingAttendance.creatorId === currentUser?.id ||
                (role === 'INSTRUCTOR' && existingAttendance.enrollment.instructorId === currentUser?.id));

        if (!isAllowed) {
            return NextResponse.json({ error: '해당 출결 기록을 수정할 권한이 없습니다.' }, { status: 403 });
        }

        const { ymd, date: targetDate } = normalizeToUtcNoon(date);
        const { start: dayStart, end: dayEnd } = getUtcDayBounds(ymd);

        await prisma.$transaction(async (tx) => {
            // 동일 일자 중복 방어
            await tx.attendance.deleteMany({
                where: {
                    enrollmentId,
                    date: { gte: dayStart, lte: dayEnd },
                    NOT: { id }
                }
            });

            await tx.attendance.update({
                where: { id },
                data: {
                    enrollmentId,
                    date: targetDate,
                    status: status === 'SICK' ? 'EXCUSED' : status
                }
            });
        });

        await syncStudentDepositsAndBillings(existingAttendance.enrollment.studentId);

        return NextResponse.json({ message: '출결 수정 완료', ymd });
    } catch (error) {
        console.error('Update Attendance Error:', error);
        return NextResponse.json({ error: '출결 수정 중 오류가 발생했습니다.' }, { status: 500 });
    }
}

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
    try {
        const { id } = await params;
        const session = await getServerSession(authOptions);
        if (!session?.user?.email) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const attendance = await prisma.attendance.findUnique({
            where: { id },
            include: { enrollment: true }
        });

        if (!attendance) {
            return NextResponse.json({ error: '출결 기록을 찾을 수 없습니다.' }, { status: 404 });
        }

        const currentUser = await prisma.user.findUnique({
            where: { email: session.user.email },
            select: { id: true }
        });

        const role = session.user.role;
        const canEdit = await checkServerMenuEditAccess('attendance', role);
        const isAllowed =
            canEdit &&
            (role === 'OWNER' ||
                role === 'ADMIN' ||
                attendance.creatorId === currentUser?.id ||
                (role === 'INSTRUCTOR' && attendance.enrollment.instructorId === currentUser?.id));

        if (!isAllowed) {
            return NextResponse.json({ error: '해당 출결 기록을 삭제할 권한이 없습니다.' }, { status: 403 });
        }

        await prisma.attendance.delete({
            where: { id }
        });

        await syncStudentDepositsAndBillings(attendance.enrollment.studentId);

        return NextResponse.json({ message: '출결 기록이 삭제되었습니다.' });
    } catch (error) {
        console.error('Delete Attendance Error:', error);
        return NextResponse.json({ error: '출결 삭제 중 오류가 발생했습니다.' }, { status: 500 });
    }
}
