import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth/next';
import { authOptions } from '@/app/api/auth/[...nextauth]/route';
import { prisma } from '@/lib/prisma';
import { checkServerMenuEditAccess } from '@/lib/menuConfigServer';
import {
    syncStudentDepositorFromDeposits,
    syncStudentInstructorFromLatestDeposit
} from '@/lib/syncStudentInstructor';
import {
    SplitMatchItem,
    ensureStudentAndEnrollment,
    resolveInstructorUser,
    saveStudentAliasesFromDescription,
    syncStudentDepositsAndBillings
} from '@/lib/depositBillingSync';

export async function PATCH(
    req: Request,
    { params }: { params: Promise<{ id: string }> }
) {
    try {
        const session = await getServerSession(authOptions);
        if (!session?.user?.email) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const role = session.user.role;
        const canEdit = await checkServerMenuEditAccess('billing', role);
        if (!canEdit) {
            return NextResponse.json({ error: '입금 대사 수정·삭제 권한이 없습니다. (보기 전용)' }, { status: 403 });
        }

        const { id } = await params;
        const previous = await prisma.depositRecord.findUnique({
            where: { id }
        });

        if (!previous) {
            return NextResponse.json({ error: '입금 내역을 찾을 수 없습니다.' }, { status: 404 });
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
            splits,
            billingYear,
            billingMonth
        } = body;

        const instructors = await prisma.user.findMany({
            where: { role: 'INSTRUCTOR' },
            select: { id: true, name: true }
        });

        const effectiveDate = depositDate ? new Date(depositDate) : previous.depositDate;
        const effectiveAmount = amount !== undefined ? Number(amount) : previous.amount;
        const effectiveDesc = description !== undefined ? description.trim() : previous.description;

        const affectedStudentIds = new Set<string>();
        if (previous.studentId) affectedStudentIds.add(previous.studentId);
        if (previous.splitJson) {
            try {
                const oldSplits: SplitMatchItem[] = JSON.parse(previous.splitJson);
                oldSplits.forEach((s) => {
                    if (s.studentId) affectedStudentIds.add(s.studentId);
                });
            } catch {
                // ignore
            }
        }

        let updateData: any = {
            ...(depositDate ? { depositDate: effectiveDate } : {}),
            ...(amount !== undefined ? { amount: effectiveAmount } : {}),
            ...(description !== undefined ? { description: effectiveDesc } : {}),
            ...(billingYear !== undefined ? { billingYear: billingYear ? Number(billingYear) : null } : {}),
            ...(billingMonth !== undefined ? { billingMonth: billingMonth ? Number(billingMonth) : null } : {})
        };

        // 1. 합산 분할 매칭 저장 (splits 배열 전달 시)
        if (Array.isArray(splits)) {
            const validSplits: SplitMatchItem[] = [];
            let primaryStudentId: string | null = null;
            let primaryInstructorId: string | null = null;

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
                    effectiveDate,
                    session.user.id
                );

                if (!primaryStudentId) primaryStudentId = ensured.studentId;
                if (!primaryInstructorId && resolvedInst) primaryInstructorId = resolvedInst.id;
                affectedStudentIds.add(ensured.studentId);

                await saveStudentAliasesFromDescription(
                    ensured.studentId,
                    ensured.studentName,
                    effectiveDesc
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
                updateData = {
                    ...updateData,
                    studentId: primaryStudentId,
                    instructorId: primaryInstructorId,
                    matchedStudentName: validSplits
                        .map((v) => `${v.studentName}(${v.amount.toLocaleString()}₫)`)
                        .join(' / '),
                    splitJson: JSON.stringify(validSplits),
                    reconciliationStatus: '입금확인'
                };
            } else {
                updateData = {
                    ...updateData,
                    studentId: null,
                    matchedStudentName: null,
                    splitJson: null,
                    reconciliationStatus: '미확인'
                };
            }
        }
        // 2. 인라인 또는 모달 단일 매칭 변경
        else {
            const hasInstructorParam =
                instructorId !== undefined || instructorName !== undefined;
            const resolvedInst = hasInstructorParam
                ? resolveInstructorUser(instructorId || instructorName, instructors)
                : null;

            if (hasInstructorParam) {
                updateData.instructorId = resolvedInst ? resolvedInst.id : null;
            }

            const finalInstId =
                updateData.instructorId !== undefined
                    ? updateData.instructorId
                    : previous.instructorId;
            const finalInstObj = instructors.find((i) => i.id === finalInstId) || null;

            if (studentName !== undefined) {
                const trimmedStudent = String(studentName || '').trim();
                if (!trimmedStudent) {
                    // 매칭 해제
                    updateData.studentId = null;
                    updateData.matchedStudentName = null;
                    updateData.splitJson = null;
                    updateData.reconciliationStatus = reconciliationStatus || '미확인';
                } else {
                    const ensured = await ensureStudentAndEnrollment(
                        trimmedStudent,
                        finalInstId,
                        finalInstObj?.name || null,
                        effectiveAmount,
                        effectiveDate,
                        session.user.id
                    );
                    updateData.studentId = ensured.studentId;
                    updateData.matchedStudentName = ensured.studentName;
                    updateData.splitJson = null;
                    updateData.reconciliationStatus = reconciliationStatus || '입금확인';
                    affectedStudentIds.add(ensured.studentId);

                    await saveStudentAliasesFromDescription(
                        ensured.studentId,
                        ensured.studentName,
                        effectiveDesc
                    );
                }
            } else {
                if (studentId !== undefined) {
                    updateData.studentId = studentId || null;
                    updateData.splitJson = null;
                    if (studentId) {
                        const st = await prisma.student.findUnique({
                            where: { id: studentId },
                            select: { id: true, name: true }
                        });
                        if (st) {
                            await ensureStudentAndEnrollment(
                                st.name,
                                finalInstId,
                                finalInstObj?.name || null,
                                effectiveAmount,
                                effectiveDate,
                                session.user.id
                            );
                            affectedStudentIds.add(st.id);
                            await saveStudentAliasesFromDescription(
                                st.id,
                                st.name,
                                effectiveDesc
                            );
                            if (matchedStudentName === undefined) {
                                updateData.matchedStudentName = st.name;
                            }
                        }
                    }
                }
                if (matchedStudentName !== undefined) {
                    updateData.matchedStudentName = matchedStudentName?.trim() || null;
                }
                if (reconciliationStatus !== undefined) {
                    updateData.reconciliationStatus = reconciliationStatus;
                }
            }
        }

        const updated = await prisma.depositRecord.update({
            where: { id },
            data: updateData,
            include: {
                instructor: { select: { id: true, name: true } },
                student: { select: { id: true, name: true } }
            }
        });

        for (const sid of affectedStudentIds) {
            if (previous.studentId === sid && updated.studentId !== sid) {
                await syncStudentDepositorFromDeposits(sid, { replaceExisting: true });
            }
            await syncStudentInstructorFromLatestDeposit(sid);
            await syncStudentDepositsAndBillings(sid);
        }

        return NextResponse.json({ deposit: updated });
    } catch (error) {
        console.error('PATCH Deposit Error:', error);
        return NextResponse.json(
            { error: '입금 내역 수정에 실패했습니다.' },
            { status: 500 }
        );
    }
}

export async function DELETE(
    _req: Request,
    { params }: { params: Promise<{ id: string }> }
) {
    try {
        const session = await getServerSession(authOptions);
        if (!session?.user?.email) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const role = session.user.role;
        const canEdit = await checkServerMenuEditAccess('billing', role);
        if (!canEdit) {
            return NextResponse.json({ error: '입금 대사 수정·삭제 권한이 없습니다. (보기 전용)' }, { status: 403 });
        }

        const { id } = await params;
        const existing = await prisma.depositRecord.findUnique({
            where: { id },
            select: { studentId: true, splitJson: true }
        });

        await prisma.depositRecord.delete({ where: { id } });

        const affectedIds = new Set<string>();
        if (existing?.studentId) affectedIds.add(existing.studentId);
        if (existing?.splitJson) {
            try {
                const sp: SplitMatchItem[] = JSON.parse(existing.splitJson);
                sp.forEach((s) => {
                    if (s.studentId) affectedIds.add(s.studentId);
                });
            } catch {
                // ignore
            }
        }

        for (const sid of affectedIds) {
            await syncStudentDepositorFromDeposits(sid, { replaceExisting: true });
            await syncStudentInstructorFromLatestDeposit(sid);
            await syncStudentDepositsAndBillings(sid);
        }

        return NextResponse.json({ message: '입금 내역이 삭제되었습니다.' });
    } catch (error) {
        console.error('DELETE Deposit Error:', error);
        return NextResponse.json(
            { error: '입금 내역 삭제에 실패했습니다.' },
            { status: 500 }
        );
    }
}
