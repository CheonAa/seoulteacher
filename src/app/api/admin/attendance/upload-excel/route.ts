import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth/next';
import { authOptions } from '@/app/api/auth/[...nextauth]/route';
import { prisma } from '@/lib/prisma';
import { importAttendanceExcelBuffers } from '@/lib/attendanceExcelParser';

export async function POST(req: Request) {
    try {
        const session = await getServerSession(authOptions);
        if (!session?.user?.email) {
            return NextResponse.json({ error: '로그인이 필요합니다.' }, { status: 401 });
        }

        // 대표 원장(OWNER) 전용 권한 검증
        if (session.user.role !== 'OWNER') {
            return NextResponse.json(
                { error: '대표 원장(OWNER)만 출결 엑셀 파일을 업로드할 수 있습니다.' },
                { status: 403 }
            );
        }

        const currentUser = await prisma.user.findUnique({
            where: { email: session.user.email },
            select: { id: true }
        });

        const formData = await req.formData();
        const uploadedFiles = formData.getAll('files') as File[];
        const singleFile = formData.get('file') as File | null;
        const overrideInstructorId = (formData.get('instructorId') as string | null)?.trim() || undefined;

        const fileList: File[] =
            uploadedFiles.length > 0 ? uploadedFiles : singleFile ? [singleFile] : [];

        if (fileList.length === 0) {
            return NextResponse.json(
                { error: '업로드할 출결 엑셀 파일(.xlsx, .xls)을 선택해주세요.' },
                { status: 400 }
            );
        }

        const bufferInputs: { buffer: Buffer; fileName: string; instructorId?: string }[] = [];
        for (const f of fileList) {
            const arrayBuf = await f.arrayBuffer();
            bufferInputs.push({
                buffer: Buffer.from(arrayBuf),
                fileName: f.name,
                instructorId: fileList.length === 1 ? overrideInstructorId : undefined
            });
        }

        const summary = await importAttendanceExcelBuffers(bufferInputs, currentUser?.id || null);

        return NextResponse.json({
            success: true,
            message: `총 ${summary.results.length}개 파일에서 ${summary.totalMatchedStudents}명 수강생의 일별 출결 ${summary.totalSavedDays.toLocaleString()}건이 반영되었습니다.`,
            ...summary
        });
    } catch (error: any) {
        console.error('Attendance Excel Upload Error:', error);
        return NextResponse.json(
            { error: error.message || '출결 엑셀 반영 중 오류가 발생했습니다.' },
            { status: 500 }
        );
    }
}
