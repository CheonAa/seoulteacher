import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth/next';
import { authOptions } from '@/app/api/auth/[...nextauth]/route';
import { prisma } from '@/lib/prisma';
import { getUtcMonthBounds } from '@/lib/attendanceDate';

export async function GET(
    request: Request,
    { params }: { params: Promise<{ id: string }> }
) {
    try {
        const { id } = await params;
        const session = await getServerSession(authOptions);

        if (!session?.user?.email) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const { searchParams } = new URL(request.url);
        const yearParam = searchParams.get('year');
        const monthParam = searchParams.get('month');

        let dateFilter = {};
        if (yearParam && monthParam) {
            const year = parseInt(yearParam, 10);
            const month = parseInt(monthParam, 10);
            const { start: startDate, end: endDate } = getUtcMonthBounds(year, month);

            dateFilter = {
                date: {
                    gte: startDate,
                    lte: endDate
                }
            };
        }

        let instructorFilter: any = {};
        if (session.user.role === 'INSTRUCTOR') {
            const currentUser = await prisma.user.findUnique({
                where: { email: session.user.email },
                select: { id: true }
            });
            if (currentUser) {
                instructorFilter = { instructorId: currentUser.id };
            }
        }

        const attendances = await prisma.attendance.findMany({
            where: {
                enrollment: {
                    studentId: id,
                    ...instructorFilter
                },
                ...dateFilter
            },
            include: {
                enrollment: {
                    select: {
                        id: true,
                        subjectName: true,
                        instructorId: true,
                        startDate: true,
                        instructor: { select: { id: true, name: true } }
                    }
                }
            },
            orderBy: {
                date: 'asc'
            }
        });

        return NextResponse.json(attendances);
    } catch (error) {
        console.error('Error fetching student attendances:', error);
        return NextResponse.json(
            { error: 'Failed to fetch attendance data' },
            { status: 500 }
        );
    }
}
