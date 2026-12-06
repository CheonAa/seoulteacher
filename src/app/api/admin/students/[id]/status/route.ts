import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth/next';
import { authOptions } from '@/app/api/auth/[...nextauth]/route';
import { prisma } from '@/lib/prisma';
import { checkServerMenuEditAccess } from '@/lib/menuConfigServer';

export async function PATCH(
    req: Request,
    { params }: { params: Promise<{ id: string }> }
) {
    try {
        const { id } = await params;
        const session = await getServerSession(authOptions);
        if (!session?.user?.email) {
            return NextResponse.json({ error: '로그인이 필요합니다.' }, { status: 401 });
        }

        const role = session.user.role;
        if (role !== 'OWNER' && role !== 'ADMIN' && role !== 'INSTRUCTOR') {
            return NextResponse.json({ error: '수정 권한이 없습니다.' }, { status: 403 });
        }

        const canEdit = await checkServerMenuEditAccess('students', role);
        if (!canEdit) {
            return NextResponse.json(
                { error: '현재 학생 관리 메뉴가 보기 전용 권한으로 설정되어 있습니다.' },
                { status: 403 }
            );
        }

        const currentUser = await prisma.user.findUnique({
            where: { email: session.user.email },
            select: { id: true }
        });

        const student = await prisma.student.findUnique({
            where: { id },
            include: { enrollments: true }
        });

        if (!student) {
            return NextResponse.json({ error: '학생을 찾을 수 없습니다.' }, { status: 404 });
        }

        if (role === 'INSTRUCTOR') {
            const isCreator = student.creatorId === currentUser?.id;
            const isAssigned = student.enrollments.some(
                (enr) => enr.instructorId === currentUser?.id
            );
            if (!isCreator && !isAssigned) {
                return NextResponse.json(
                    { error: '본인이 등록했거나 담당 중인 학생의 상태만 변경할 수 있습니다.' },
                    { status: 403 }
                );
            }
        }

        const body = await req.json();
        const rawStatus = String(body.enrollmentStatus || '').trim().toUpperCase();
        if (rawStatus !== 'ENROLLED' && rawStatus !== 'PAUSED' && rawStatus !== 'WITHDRAWN') {
            return NextResponse.json(
                { error: '유효하지 않은 재원 상태값입니다. (ENROLLED / PAUSED / WITHDRAWN)' },
                { status: 400 }
            );
        }

        const updatedStudent = await prisma.student.update({
            where: { id },
            data: { enrollmentStatus: rawStatus } as any
        });

        // 수강 과목(Enrollment) 상태도 일관성 있게 동기화
        const targetEnrollmentStatus =
            rawStatus === 'ENROLLED'
                ? 'ACTIVE'
                : rawStatus === 'PAUSED'
                  ? 'PAUSED'
                  : 'CLOSED';

        const enrollmentWhere =
            role === 'INSTRUCTOR' && currentUser?.id
                ? { studentId: id, instructorId: currentUser.id }
                : { studentId: id };

        await prisma.enrollment.updateMany({
            where: enrollmentWhere,
            data: {
                status: targetEnrollmentStatus,
                ...(rawStatus === 'WITHDRAWN' ? { endDate: new Date() } : { endDate: null })
            }
        });

        return NextResponse.json({
            message: '재원 상태가 변경되었습니다.',
            enrollmentStatus: (updatedStudent as any).enrollmentStatus || rawStatus
        });
    } catch (error) {
        console.error('PATCH Student Status Error:', error);
        return NextResponse.json(
            { error: '재원 상태 변경 중 오류가 발생했습니다.' },
            { status: 500 }
        );
    }
}
