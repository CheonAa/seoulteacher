import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth/next';
import { authOptions } from '@/app/api/auth/[...nextauth]/route';
import { prisma } from '@/lib/prisma';
import { checkServerMenuEditAccess } from '@/lib/menuConfigServer';
import * as XLSX from 'xlsx';
import {
    saveStudentAliasesFromDescription,
    syncStudentDepositsAndBillings
} from '@/lib/depositBillingSync';
import { syncStudentInstructorFromLatestDeposit } from '@/lib/syncStudentInstructor';

function parseShbDateToUtc(rawVal: any): Date | null {
    if (rawVal === null || rawVal === undefined || rawVal === '') return null;

    if (rawVal instanceof Date && !isNaN(rawVal.getTime())) {
        return new Date(
            Date.UTC(rawVal.getFullYear(), rawVal.getMonth(), rawVal.getDate(), 0, 0, 0)
        );
    }

    if (typeof rawVal === 'number') {
        const parsed = XLSX.SSF.parse_date_code(rawVal);
        if (parsed && parsed.y && parsed.m && parsed.d) {
            return new Date(Date.UTC(parsed.y, parsed.m - 1, parsed.d, 0, 0, 0));
        }
    }

    const str = String(rawVal).trim().split(/\s+/)[0];
    if (!str) return null;

    // YYYY-MM-DD or YYYY/MM/DD or YYYY.MM.DD
    const ymdMatch = str.match(/^(\d{4})[\/\-\.](\d{1,2})[\/\-\.](\d{1,2})$/);
    if (ymdMatch) {
        const y = Number(ymdMatch[1]);
        const m = Number(ymdMatch[2]);
        const d = Number(ymdMatch[3]);
        if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
            return new Date(Date.UTC(y, m - 1, d, 0, 0, 0));
        }
    }

    // Vietnamese SHB DD/MM/YYYY or DD-MM-YYYY
    const dmyMatch = str.match(/^(\d{1,2})[\/\-\.](\d{1,2})[\/\-\.](\d{2,4})$/);
    if (dmyMatch) {
        const d = Number(dmyMatch[1]);
        const m = Number(dmyMatch[2]);
        let y = Number(dmyMatch[3]);
        if (y < 100) y += 2000;
        if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
            return new Date(Date.UTC(y, m - 1, d, 0, 0, 0));
        }
    }

    return null;
}

function parseAmount(rawVal: any): number {
    if (typeof rawVal === 'number') return Math.round(rawVal);
    if (!rawVal) return 0;
    const str = String(rawVal).trim();
    // Handle decimals like "8,000,000.00" -> strip ".00" first
    const withoutCents = str.replace(/\.\d{1,2}$/, '');
    const digits = withoutCents.replace(/[^0-9-]/g, '');
    const num = parseInt(digits, 10);
    return Number.isNaN(num) ? 0 : num;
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
            return NextResponse.json({ error: '신한은행 엑셀 업로드 편집 권한이 없습니다. (보기 전용)' }, { status: 403 });
        }

        const formData = await req.formData();
        const file = formData.get('file') as File | null;
        if (!file) {
            return NextResponse.json({ error: '업로드할 신한은행 엑셀 파일을 선택해주세요.' }, { status: 400 });
        }

        const arrayBuffer = await file.arrayBuffer();
        const workbook = XLSX.read(arrayBuffer, { type: 'array', cellDates: false });
        const firstSheetName = workbook.SheetNames[0];
        if (!firstSheetName) {
            return NextResponse.json({ error: '엑셀 시트를 찾을 수 없습니다.' }, { status: 400 });
        }

        const sheet = workbook.Sheets[firstSheetName];
        const rows: any[][] = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' });

        if (rows.length < 2) {
            return NextResponse.json({ error: '입금 데이터가 비어 있습니다.' }, { status: 400 });
        }

        // 헤더 행 자동 탐색 (상단 계좌 요약 메타데이터가 있는 SHB 원본 엑셀도 자동 인식)
        let headerRowIdx = -1;
        let dateCol = -1;
        let creditCol = -1;
        let notesCol = -1;
        let refCol = -1;
        let studentCol = -1;
        let teacherCol = -1;

        for (let r = 0; r < Math.min(rows.length, 20); r++) {
            const rowCells = rows[r].map((c) => String(c || '').trim().toLowerCase());
            const dIdx = rowCells.findIndex((c) =>
                /입금일|거래일|일자|날짜|trans.*date|^date$|ngay/i.test(c)
            );
            const cIdx = rowCells.findIndex(
                (c) =>
                    (/입금|입금액|credit|deposit|ghi co/i.test(c) && !/입금자|적요/.test(c))
            );
            const nIdx = rowCells.findIndex((c) =>
                /적요|비고|내용|입금자|note|description|remark|narrative|noi dung/i.test(c)
            );

            if (dIdx !== -1 && cIdx !== -1) {
                headerRowIdx = r;
                dateCol = dIdx;
                creditCol = cIdx;
                notesCol = nIdx;
                refCol = rowCells.findIndex((c) => /참조|계좌|ref/i.test(c));
                studentCol = rowCells.findIndex((c) => /매칭\s*수강생|수강생명/i.test(c));
                teacherCol = rowCells.findIndex((c) => /담당\s*강사|강사명/i.test(c));
                break;
            }
        }

        // 헤더 명칭이 없는 순수 SHB 포맷 폴백 (academy_manager.php 기본 인덱스: 0=일자, 3=입금액, 6=적요)
        if (headerRowIdx === -1) {
            headerRowIdx = 0;
            dateCol = 0;
            creditCol = 3;
            notesCol = 6;
        }

        // 매칭 후보 데이터 로드 (학생, 수강정보, 학부모, 다중 입금자 별칭, 강사)
        const [students, aliases, instructors, existingDeposits] = await Promise.all([
            prisma.student.findMany({
                include: {
                    enrollments: {
                        where: { status: 'ACTIVE' },
                        orderBy: { createdAt: 'desc' }
                    },
                    parents: true
                }
            }),
            prisma.studentAlias.findMany(),
            prisma.user.findMany({
                where: { role: 'INSTRUCTOR' },
                select: { id: true, name: true }
            }),
            prisma.depositRecord.findMany({
                select: { depositDate: true, amount: true, description: true }
            })
        ]);

        // 중복 방지 키 세트 (UTC YYYY-MM-DD | 금액 | 정규화된 적요)
        const existingKeys = new Set<string>(
            existingDeposits.map(
                (d) =>
                    `${d.depositDate.toISOString().slice(0, 10)}|${d.amount}|${d.description
                        .trim()
                        .toLowerCase()}`
            )
        );

        // 자동 매칭 키워드 테이블 구성 (긴 키워드 우선 매칭하여 오매칭 방지)
        interface KeywordCandidate {
            keywordLower: string;
            studentId: string;
            studentName: string;
            instructorId: string | null;
            accountNumber?: string | null;
        }

        const keywordList: KeywordCandidate[] = [];
        const studentById = new Map(students.map((s) => [s.id, s]));

        for (const s of students) {
            const primaryInstId = s.enrollments[0]?.instructorId || null;

            const addKw = (kw?: string | null) => {
                const clean = (kw || '').trim();
                if (clean.length < 2) return;
                keywordList.push({
                    keywordLower: clean.toLowerCase(),
                    studentId: s.id,
                    studentName: s.name,
                    instructorId: primaryInstId
                });
            };

            addKw(s.name);
            addKw(s.englishName);

            for (const p of s.parents) {
                addKw(p.name);
                addKw(p.englishName);
            }

            for (const enr of s.enrollments) {
                if (enr.depositorName) {
                    enr.depositorName
                        .split(/[\/,]/)
                        .forEach((part) => addKw(part));
                }
            }
        }

        for (const al of aliases) {
            const st = studentById.get(al.studentId);
            if (!st) continue;
            const clean = al.aliasName.trim();
            if (clean.length < 2) continue;
            keywordList.push({
                keywordLower: clean.toLowerCase(),
                studentId: st.id,
                studentName: st.name,
                instructorId: st.enrollments[0]?.instructorId || null
            });
        }

        // 긴 키워드부터 매칭하도록 정렬
        keywordList.sort((a, b) => b.keywordLower.length - a.keywordLower.length);

        let imported = 0;
        let skipped = 0;
        let matched = 0;
        let unmatched = 0;
        const affectedStudentIds = new Set<string>();
        const baseTime = Date.now();

        for (let r = headerRowIdx + 1; r < rows.length; r++) {
            const row = rows[r];
            if (!row || row.length === 0) continue;

            const parsedDate = parseShbDateToUtc(row[dateCol]);
            const creditAmt = parseAmount(row[creditCol]);
            if (!parsedDate || creditAmt <= 0) continue;

            const notes = notesCol >= 0 ? String(row[notesCol] || '').trim() : '';
            const refStr = refCol >= 0 ? String(row[refCol] || '').trim() : '';
            const explicitTeacher = teacherCol >= 0 ? String(row[teacherCol] || '').trim() : '';
            const explicitStudent = studentCol >= 0 ? String(row[studentCol] || '').trim() : '';

            // 제외 강사 필터 (김왕진, 이철우)
            if (explicitTeacher === '김왕진' || explicitTeacher === '이철우') {
                skipped += 1;
                continue;
            }

            const dupKey = `${parsedDate.toISOString().slice(0, 10)}|${creditAmt}|${notes.toLowerCase()}`;
            if (existingKeys.has(dupKey)) {
                skipped += 1;
                continue;
            }
            existingKeys.add(dupKey);

            let matchedStudentId: string | null = null;
            let matchedStudentName: string | null = null;
            let matchedInstructorId: string | null = null;

            // 0. 엑셀에 명시된 매칭 수강생/강사가 있는 경우
            if (explicitStudent && explicitStudent !== '-') {
                const stFound = students.find((s) => s.name === explicitStudent);
                if (stFound) {
                    matchedStudentId = stFound.id;
                    matchedStudentName = stFound.name;
                    matchedInstructorId = stFound.enrollments[0]?.instructorId || null;
                }
            }

            // 1. 가상계좌 / 참조번호 매칭
            if (!matchedStudentId && refStr) {
                for (const s of students) {
                    const enrWithAcc = s.enrollments.find(
                        (e) => e.accountNumber && refStr.includes(e.accountNumber)
                    );
                    if (enrWithAcc) {
                        matchedStudentId = s.id;
                        matchedStudentName = s.name;
                        matchedInstructorId = enrWithAcc.instructorId;
                        break;
                    }
                }
            }

            // 2. 적요(Notes) 내 학생명 / 영문명 / 입금자 별칭 자동 매칭
            if (!matchedStudentId && notes) {
                const notesLower = notes.toLowerCase();
                for (const cand of keywordList) {
                    if (notesLower.includes(cand.keywordLower)) {
                        matchedStudentId = cand.studentId;
                        matchedStudentName = cand.studentName;
                        matchedInstructorId = cand.instructorId;
                        break;
                    }
                }
            }

            // 명시된 강사명이 있으면 강사 오버라이드
            if (explicitTeacher && explicitTeacher !== '-') {
                const normT =
                    explicitTeacher === '유재숙'
                        ? '유재숙(수학)'
                        : /^thomas$/i.test(explicitTeacher)
                          ? '토마스'
                          : explicitTeacher;
                const foundInst = instructors.find((i) => i.name === normT);
                if (foundInst) matchedInstructorId = foundInst.id;
            }

            const isMatched = Boolean(matchedStudentId);
            if (isMatched) {
                matched += 1;
                affectedStudentIds.add(matchedStudentId!);
            } else {
                unmatched += 1;
            }

            await prisma.depositRecord.create({
                data: {
                    depositDate: parsedDate,
                    amount: creditAmt,
                    description: notes,
                    matchedStudentName,
                    studentId: matchedStudentId,
                    instructorId: matchedInstructorId,
                    reconciliationStatus: isMatched ? '입금확인' : '미확인',
                    isManual: false,
                    billingYear: parsedDate.getUTCFullYear(),
                    billingMonth: parsedDate.getUTCMonth() + 1,
                    createdAt: new Date(baseTime - r * 10)
                }
            });

            if (matchedStudentId && matchedStudentName) {
                await saveStudentAliasesFromDescription(matchedStudentId, matchedStudentName, notes);
            }

            imported += 1;
        }

        // 매칭된 학생들의 담당 강사 및 월별 청구·출결 회차 동기화
        for (const studentId of affectedStudentIds) {
            await syncStudentInstructorFromLatestDeposit(studentId);
            await syncStudentDepositsAndBillings(studentId);
        }

        return NextResponse.json({
            imported,
            skipped,
            matched,
            unmatched,
            message: `신한은행 엑셀에서 신규 입금 ${imported}건을 누적 반영했습니다. (자동 매칭 성공: ${matched}건, 미확인: ${unmatched}건, 중복 제외: ${skipped}건)`
        });
    } catch (error: any) {
        console.error('Upload SHB Excel Error:', error);
        return NextResponse.json(
            { error: error.message || '신한은행 엑셀 업로드 처리 중 오류가 발생했습니다.' },
            { status: 500 }
        );
    }
}
