import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth/next';
import { authOptions } from '@/app/api/auth/[...nextauth]/route';
import { prisma } from '@/lib/prisma';
import { checkServerMenuAccess, checkServerMenuEditAccess } from '@/lib/menuConfigServer';
import { syncStudentInstructorFromLatestDeposit } from '@/lib/syncStudentInstructor';
import {
    SplitMatchItem,
    ensureStudentAndEnrollment,
    resolveInstructorUser,
    saveStudentAliasesFromDescription,
    syncStudentDepositsAndBillings
} from '@/lib/depositBillingSync';

export async function GET() {
    try {
        const session = await getServerSession(authOptions);
        if (!session?.user?.email) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const role = session.user.role;
        const allowed = await checkServerMenuAccess('billing', role);

        if (!allowed) {
            return NextResponse.json({ error: '수강료·입금 내역 열람 권한이 없습니다.' }, { status: 403 });
        }

        const deposits = await prisma.depositRecord.findMany({
            include: {
                instructor: { select: { id: true, name: true } },
                student: { select: { id: true, name: true } }
            },
            orderBy: [{ depositDate: 'desc' }, { createdAt: 'desc' }]
        });

        return NextResponse.json({ deposits });
    } catch (error) {
        console.error('GET Deposits Error:', error);
        return NextResponse.json(
            { error: '입금 대사 내역을 불러오는데 실패했습니다.' },
            { status: 500 }
        );
    }
}

export async function POST(req: Request) {
    try {
        const session = await getServerSession(authOptions);
        if (!session?.user?.email) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const role = session.user.role;
        const canEdit = await checkServerMenuEditAccess('billing', role);
        if (!canEdit) {
            return NextResponse.json({ error: '입금 내역 등록·편집 권한이 없습니다. (보기 전용)' }, { status: 403 });
        }

        const body = await req.json();
        const {
            depositDate,
            amount,
            description,
            matchedStudentName,
            studentId,
            studentName,
            instructorId,
            instructorName,
            reconciliationStatus,
            isManual = true,
            splits,
            billingYear,
            billingMonth
        } = body;

        if (!depositDate || amount === undefined || amount === null) {
            return NextResponse.json(
                { error: '입금일자와 입금액은 필수입니다.' },
                { status: 400 }
            );
        }

        const parsedDate = new Date(depositDate);
        const numericAmount = Number(amount);

        const instructors = await prisma.user.findMany({
            where: { role: 'INSTRUCTOR' },
            select: { id: true, name: true }
        });

        const affectedStudentIds = new Set<string>();
        let finalStudentId: string | null = studentId || null;
        let finalInstructorId: string | null = instructorId || null;
        let finalStudentDisplay: string | null = matchedStudentName?.trim() || null;
        let finalStatus: string = reconciliationStatus || '입금확인';
        let finalSplitJson: string | null = null;

        // 케이스 A: 합산 분할 입력 (2과목 이상 / 형제 합산 입금)
        if (Array.isArray(splits) && splits.length > 0) {
            const validSplits: SplitMatchItem[] = [];
            for (const sp of splits) {
                const sName = String(sp.studentName || '').trim();
                const sAmt = Number(String(sp.amount || '0').replace(/[^0-9]/g, ''));
                if (!sName || sAmt <= 0) continue;

                const resolvedInst = resolveInstructorUser(
                    sp.instructorId || sp.instructorName,
                    instructors
                );

                const ensured = await ensureStudentAndEnrollment(
                    sName,
                    resolvedInst?.id || null,
                    resolvedInst?.name || null,
                    sAmt,
                    parsedDate,
                    session.user.id
                );

                if (!finalStudentId) finalStudentId = ensured.studentId;
                if (!finalInstructorId && resolvedInst) finalInstructorId = resolvedInst.id;
                affectedStudentIds.add(ensured.studentId);

                await saveStudentAliasesFromDescription(
                    ensured.studentId,
                    ensured.studentName,
                    description
                );

                validSplits.push({
                    studentId: ensured.studentId,
                    studentName: ensured.studentName,
                    instructorId: resolvedInst?.id,
                    instructorName: resolvedInst?.name || sp.instructorName || '',
                    amount: sAmt
                });
            }

            if (validSplits.length > 0) {
                finalSplitJson = JSON.stringify(validSplits);
                finalStudentDisplay = validSplits
                    .map((v) => `${v.studentName}(${v.amount.toLocaleString()}₫)`)
                    .join(' / ');
                finalStatus = '입금확인';
            }
        }
        // 케이스 B: 단일 수강생 입력
        else {
            const resolvedInst = resolveInstructorUser(
                instructorId || instructorName,
                instructors
            );
            if (resolvedInst) finalInstructorId = resolvedInst.id;

            const rawName = (studentName || matchedStudentName || '').trim();
            if (finalStudentId) {
                const st = await prisma.student.findUnique({
                    where: { id: finalStudentId },
                    select: { id: true, name: true }
                });
                if (st) {
                    if (!finalStudentDisplay) finalStudentDisplay = st.name;
                    await ensureStudentAndEnrollment(
                        st.name,
                        finalInstructorId,
                        resolvedInst?.name || null,
                        numericAmount,
                        parsedDate,
                        session.user.id
                    );
                    affectedStudentIds.add(st.id);
                    await saveStudentAliasesFromDescription(st.id, st.name, description);
                }
            } else if (rawName) {
                const ensured = await ensureStudentAndEnrollment(
                    rawName,
                    finalInstructorId,
                    resolvedInst?.name || null,
                    numericAmount,
                    parsedDate,
                    session.user.id
                );
                finalStudentId = ensured.studentId;
                finalStudentDisplay = ensured.studentName;
                affectedStudentIds.add(ensured.studentId);
                await saveStudentAliasesFromDescription(
                    ensured.studentId,
                    ensured.studentName,
                    description
                );
            } else if (!reconciliationStatus) {
                finalStatus = '미확인';
            }
        }

        const created = await prisma.depositRecord.create({
            data: {
                depositDate: parsedDate,
                amount: numericAmount,
                description: description?.trim() || '',
                matchedStudentName: finalStudentDisplay,
                studentId: finalStudentId,
                instructorId: finalInstructorId,
                reconciliationStatus: finalStatus,
                isManual: Boolean(isManual),
                splitJson: finalSplitJson,
                billingYear: billingYear ? Number(billingYear) : parsedDate.getUTCFullYear(),
                billingMonth: billingMonth ? Number(billingMonth) : parsedDate.getUTCMonth() + 1
            },
            include: {
                instructor: { select: { id: true, name: true } },
                student: { select: { id: true, name: true } }
            }
        });

        for (const sid of affectedStudentIds) {
            await syncStudentInstructorFromLatestDeposit(sid);
            await syncStudentDepositsAndBillings(sid);
        }

        return NextResponse.json({ deposit: created }, { status: 201 });
    } catch (error) {
        console.error('POST Deposit Error:', error);
        return NextResponse.json(
            { error: '입금 내역 등록에 실패했습니다.' },
            { status: 500 }
        );
    }
}
