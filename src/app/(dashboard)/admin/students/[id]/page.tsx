import { Metadata } from 'next';
import { prisma } from '@/lib/prisma';
import { notFound } from 'next/navigation';
import { ArrowLeft, User, Phone, MapPin, GraduationCap, Calendar, CreditCard, UserCheck } from 'lucide-react';
import { format } from 'date-fns';
import Link from 'next/link';
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import { extractDateYmd } from '@/lib/attendanceDate';
import { computeEnrollmentBillingChain } from '@/lib/depositBillingSync';
import { getServerMenuPermissions } from '@/lib/menuConfigServer';
import StudentConsultationBoard from './StudentConsultationBoard';
import StudentAttendanceCalendar from '@/components/StudentAttendanceCalendar';
import StudentBillingHistory from './StudentBillingHistory';
import OwnerEnrollmentBaseEditor from './OwnerEnrollmentBaseEditor';
import StudentStatusSelector from './StudentStatusSelector';
import ManualHelpButton from '@/components/manual/ManualHelpButton';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
    title: '학생 상세 정보 | 관리자 대시보드',
};

export default async function StudentDetailPage({ params }: { params: Promise<{ id: string }> }) {
    const { id } = await params;
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) return null;

    const student = await prisma.student.findUnique({
        where: { id: id },
        include: {
            parents: true,
            enrollments: {
                include: {
                    instructor: {
                        select: { id: true, name: true }
                    }
                }
            },
        }
    });

    if (!student) {
        notFound();
    }

    const currentYear = new Date().getFullYear();
    const currentMonth = new Date().getMonth() + 1;
    const role = session.user.role;
    const currentUser = session.user.email
        ? await prisma.user.findUnique({
              where: { email: session.user.email },
              select: { id: true }
          })
        : null;
    const currentUserId = currentUser?.id || session.user.id;

    const { canEdit } = await getServerMenuPermissions('students', role);
    const { canEdit: canEditAttendance } = await getServerMenuPermissions('attendance', role);
    const isOwner = role === 'OWNER';
    const isInstructor = role === 'INSTRUCTOR';

    const canEditThisStudent =
        canEdit &&
        (role === 'OWNER' ||
            role === 'ADMIN' ||
            student.creatorId === currentUserId ||
            student.enrollments.some((e) => e.instructorId === currentUserId));

    const studentEnrollmentStatus: 'ENROLLED' | 'PAUSED' | 'WITHDRAWN' =
        (student as any).enrollmentStatus === 'PAUSED'
            ? 'PAUSED'
            : (student as any).enrollmentStatus === 'WITHDRAWN'
              ? 'WITHDRAWN'
              : 'ENROLLED';

    const allStudentDepositors = Array.from(
        new Set(
            student.enrollments
                .flatMap((e) => (e.depositorName ? e.depositorName.split(',') : []))
                .map((s) => s.trim())
                .filter(Boolean)
        )
    );

    const visibleEnrollments = isInstructor
        ? student.enrollments.filter(e => e.instructorId === currentUserId)
        : student.enrollments;

    const enrollmentIds = visibleEnrollments.map(e => e.id);
    const allBillingsRaw = await prisma.monthlyBilling.findMany({
        where: { enrollmentId: { in: enrollmentIds } },
        include: { enrollment: true },
        orderBy: [{ year: 'desc' }, { month: 'desc' }]
    });

    const billingsByEnr = new Map<string, typeof allBillingsRaw>();
    for (const b of allBillingsRaw) {
        const arr = billingsByEnr.get(b.enrollmentId) || [];
        arr.push(b);
        billingsByEnr.set(b.enrollmentId, arr);
    }

    const chainMapByEnr = new Map<string, ReturnType<typeof computeEnrollmentBillingChain>>();
    for (const env of visibleEnrollments) {
        chainMapByEnr.set(
            env.id,
            computeEnrollmentBillingChain(env, billingsByEnr.get(env.id) || [])
        );
    }

    const allBillings = allBillingsRaw.map((b) => {
        const chain = chainMapByEnr.get(b.enrollmentId)?.byBillingId.get(b.id);
        return {
            ...b,
            effectiveRemaining: chain ? chain.effectiveRemaining : b.carryOverSessions
        };
    });

    const currentMonthBillings = allBillings.filter(
        b => b.year === currentYear && b.month === currentMonth
    );

    return (
        <div className="space-y-6 max-w-6xl mx-auto">
            <div className="flex items-center justify-between border-b border-slate-200 pb-4">
                <div className="flex items-center gap-4">
                    <Link
                        href="/admin/students"
                        className="p-2 text-slate-400 hover:text-slate-600 rounded-full hover:bg-slate-100 transition-colors"
                    >
                        <ArrowLeft className="w-5 h-5" />
                    </Link>
                    <div>
                        <h1 className="text-2xl font-bold tracking-tight text-slate-900 flex flex-wrap items-center gap-2">
                            <span className="text-blue-600">{student.name}</span> 학생 상세 정보
                            <span
                                className={`text-xs font-bold px-2.5 py-0.5 rounded-full border ${
                                    studentEnrollmentStatus === 'ENROLLED'
                                        ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                                        : studentEnrollmentStatus === 'PAUSED'
                                          ? 'bg-amber-100 text-amber-800 border-amber-200'
                                          : 'bg-rose-100 text-rose-700 border-rose-200'
                                }`}
                            >
                                {studentEnrollmentStatus === 'ENROLLED'
                                    ? '재원'
                                    : studentEnrollmentStatus === 'PAUSED'
                                      ? '휴원'
                                      : '퇴원'}
                            </span>
                        </h1>
                        <p className="text-slate-500 mt-1 text-sm">학생의 기본 정보, 재원 상태, 수강 과목별 잔여 회차 및 상담 기록을 확인합니다.</p>
                    </div>
                </div>
                <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4 w-full sm:w-auto">
                    {canEditThisStudent && (
                        <Link
                            href={`/admin/students/${student.id}/edit`}
                            className="bg-white w-full sm:w-auto text-center px-4 py-2 border border-slate-300 rounded-md text-sm font-medium text-slate-700 hover:bg-slate-50 shadow-sm transition-colors"
                        >
                            정보 수정
                        </Link>
                    )}
                </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                {/* Left Column: Info & Enrollments */}
                <div className="lg:col-span-1 space-y-6">
                    {/* Basic Info Card */}
                    <div className="bg-white shadow-sm rounded-xl border border-slate-200 overflow-hidden">
                        <div className="bg-slate-50 border-b border-slate-200 px-5 py-3 flex items-center gap-2">
                            <User className="w-4 h-4 text-emerald-600" />
                            <h2 className="font-semibold text-slate-800">기본 정보</h2>
                        </div>
                        <div className="p-5 space-y-4 text-sm">
                            <div className="flex items-start gap-3 pb-3 border-b border-slate-100">
                                <UserCheck className="w-4 h-4 text-emerald-600 mt-1" />
                                <div className="flex-1">
                                    <div className="font-medium text-slate-700 mb-1.5">재원 / 휴원 / 퇴원 구분</div>
                                    <StudentStatusSelector
                                        studentId={student.id}
                                        initialStatus={studentEnrollmentStatus}
                                        canEdit={canEditThisStudent}
                                    />
                                </div>
                            </div>
                            <div className="flex items-start gap-3">
                                <GraduationCap className="w-4 h-4 text-slate-400 mt-0.5" />
                                <div>
                                    <div className="font-medium text-slate-700">학교 / 학년</div>
                                    <div className="text-slate-600 mt-0.5">{student.school || '-'} <span className="text-slate-400">|</span> {student.grade || '-'}학년</div>
                                </div>
                            </div>
                            <div className="flex items-start gap-3">
                                <Phone className="w-4 h-4 text-slate-400 mt-0.5" />
                                <div>
                                    <div className="font-medium text-slate-700">연락처</div>
                                    <div className="text-slate-600 mt-0.5">{student.phone || '-'}</div>
                                    {student.parents.length > 0 && (
                                        <div className="mt-2 space-y-1">
                                            {student.parents.map(p => (
                                                <div key={p.id} className="text-xs text-slate-500 bg-slate-50 px-2 py-1 rounded">
                                                    <span className="font-medium">{p.relation || '학부모'} {p.name}</span>: {p.phone}
                                                </div>
                                            ))}
                                        </div>
                                    )}
                                </div>
                            </div>
                            <div className="flex items-start gap-3">
                                <CreditCard className="w-4 h-4 text-slate-400 mt-0.5" />
                                <div>
                                    <div className="font-medium text-slate-700">입금자명 (예금주)</div>
                                    {allStudentDepositors.length > 0 ? (
                                        <div className="flex flex-wrap gap-1 mt-1">
                                            {allStudentDepositors.map((depName) => (
                                                <span
                                                    key={depName}
                                                    className="text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 px-2 py-0.5 rounded"
                                                >
                                                    {depName}
                                                </span>
                                            ))}
                                        </div>
                                    ) : (
                                        <div className="text-slate-400 text-xs mt-0.5">미등록</div>
                                    )}
                                </div>
                            </div>
                            {student.shuttleStatus === 'BOARDING' && student.shuttleLocation && (
                                <div className="flex items-start gap-3">
                                    <MapPin className="w-4 h-4 text-slate-400 mt-0.5" />
                                    <div>
                                        <div className="font-medium text-slate-700">차량 탑승 정보</div>
                                        <div className="text-blue-600 font-medium mt-0.5 text-xs bg-blue-50 px-2 py-1 rounded inline-block">{student.shuttleLocation}</div>
                                    </div>
                                </div>
                            )}
                        </div>
                    </div>

                    {/* Enrollments Card */}
                    <div className="bg-white shadow-sm rounded-xl border border-slate-200 overflow-hidden">
                        <div className="bg-slate-50 border-b border-slate-200 px-5 py-3 flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                                <Calendar className="w-4 h-4 text-indigo-600" />
                                <h2 className="font-semibold text-slate-800">수강 내역 · 잔여 회차 ({visibleEnrollments.length}과목)</h2>
                            </div>
                            <ManualHelpButton sectionId="attendance_remaining" />
                        </div>
                        <div className="p-5 space-y-4">
                            {visibleEnrollments.length === 0 ? (
                                <p className="text-sm text-slate-500 text-center py-4 bg-slate-50 rounded border border-dashed border-slate-200">담당 중인 수강 과목이 없습니다.</p>
                            ) : (
                                visibleEnrollments.map(env => {
                                    const chainInfo = chainMapByEnr.get(env.id);
                                    const remainingSessions = chainInfo
                                        ? chainInfo.currentRemainingSessions
                                        : env.carryOverSessions || 0;
                                    const billing = currentMonthBillings.find(b => b.enrollmentId === env.id);
                                    const attendedThisMonth = billing ? billing.attendedSessions : 0;
                                    const startDateStr = env.startDate
                                        ? extractDateYmd(env.startDate)
                                        : new Date().toISOString().slice(0, 10);

                                    return (
                                        <div key={env.id} className="border border-slate-200 rounded-lg p-3 hover:border-blue-300 hover:shadow-sm transition-all relative overflow-hidden">
                                            <div
                                                className={`absolute left-0 top-0 bottom-0 w-1 ${
                                                    env.status === 'ACTIVE'
                                                        ? 'bg-emerald-500'
                                                        : env.status === 'PAUSED'
                                                          ? 'bg-amber-400'
                                                          : 'bg-rose-400'
                                                }`}
                                            ></div>
                                            <div className="flex justify-between items-start mb-2 pl-2">
                                                <h3 className="font-bold text-slate-800">{env.subjectName}</h3>
                                                <span
                                                    className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                                                        env.status === 'ACTIVE'
                                                            ? 'bg-emerald-100 text-emerald-800'
                                                            : env.status === 'PAUSED'
                                                              ? 'bg-amber-100 text-amber-800'
                                                              : 'bg-rose-100 text-rose-700'
                                                    }`}
                                                >
                                                    {env.status === 'ACTIVE'
                                                        ? '재원 (수강중)'
                                                        : env.status === 'PAUSED'
                                                          ? '휴원 (일시중단)'
                                                          : '퇴원 (종료)'}
                                                </span>
                                            </div>
                                            <div className="space-y-1.5 pl-2 text-xs">
                                                <div className="flex justify-between items-center bg-slate-50 px-2 py-1.5 rounded text-slate-600">
                                                    <span className="font-medium flex items-center gap-1.5"><User className="w-3 h-3 text-slate-400" /> 담당 강사</span>
                                                    <span className="font-semibold text-slate-800">{env.instructor.name}</span>
                                                </div>
                                                <div className="flex justify-between items-center text-slate-600 px-2 py-1">
                                                    <span className="font-medium flex items-center gap-1.5"><CreditCard className="w-3 h-3 text-slate-400" /> 수강료/기본횟수</span>
                                                    <span>{env.feePerSession.toLocaleString()} ₫ <span className="text-slate-400">×</span> {env.targetSessionsMonth}회</span>
                                                </div>
                                                <div className="flex justify-between items-center text-slate-600 px-2 py-1">
                                                    <span className="font-medium flex items-center gap-1.5"><Calendar className="w-3 h-3 text-slate-400" /> 수강 시작일</span>
                                                    <span className="font-semibold text-slate-800 font-mono">
                                                        {env.startDate ? startDateStr : '-'}
                                                    </span>
                                                </div>
                                                <div className="flex justify-between items-center text-slate-600 px-2 py-1 border-b border-slate-100/50 pb-2 mb-2">
                                                    <span className="font-medium flex items-center gap-1.5"><CreditCard className="w-3 h-3 text-slate-400" /> 이번 달 납부 현황</span>
                                                    {billing ? (
                                                        billing.isPaid ? (
                                                            <span className="text-emerald-700 font-medium bg-emerald-50 px-2 py-0.5 rounded text-xs border border-emerald-100">납부 완료 ({billing.paidAt ? format(new Date(billing.paidAt), 'MM/dd') : '확인'})</span>
                                                        ) : billing.targetSessions === 0 ? (
                                                            <span className="text-slate-500 font-medium bg-slate-100 px-2 py-0.5 rounded text-xs border border-slate-200">납부 불필요 (이월)</span>
                                                        ) : (
                                                            <span className="text-red-600 font-medium bg-red-50 px-2 py-0.5 rounded text-[11px] border border-red-100">미납 (납부 필요)</span>
                                                        )
                                                    ) : (
                                                        <span className="text-slate-400 font-medium bg-slate-50 px-2 py-0.5 rounded text-xs border border-slate-200">정산 대기</span>
                                                    )}
                                                </div>
                                                <div className="flex justify-between items-center px-2.5 py-2 bg-blue-50/60 rounded border border-blue-100">
                                                    <div>
                                                        <div className="font-semibold text-slate-800">현재 잔여 회차</div>
                                                        <div className="text-[11px] text-slate-500">이번 달 출석: {attendedThisMonth}회</div>
                                                    </div>
                                                    <span
                                                        className={`px-2.5 py-1 rounded-full text-xs font-bold border ${
                                                            remainingSessions >= 2
                                                                ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                                                                : remainingSessions === 1
                                                                ? 'bg-amber-100 text-amber-800 border-amber-200'
                                                                : 'bg-red-100 text-red-700 border-red-200'
                                                        }`}
                                                    >
                                                        잔여 {remainingSessions}회
                                                    </span>
                                                </div>
                                                {env.depositorName && (
                                                    <div className="flex justify-between items-center text-slate-600 px-2 py-1">
                                                        <span className="font-medium flex items-center gap-1.5"><CreditCard className="w-3 h-3 text-slate-400" /> 입금자명</span>
                                                        <span className="text-blue-600 font-medium bg-blue-50 px-1.5 rounded">{env.depositorName}</span>
                                                    </div>
                                                )}

                                                {canEdit && (isOwner || (isInstructor && env.instructorId === currentUserId)) && (
                                                    <OwnerEnrollmentBaseEditor
                                                        enrollmentId={env.id}
                                                        initialStartDate={startDateStr}
                                                        initialRemainingSessions={remainingSessions}
                                                    />
                                                )}
                                            </div>
                                        </div>
                                    );
                                })
                            )}
                        </div>
                    </div>

                    <StudentBillingHistory billings={allBillings} role={role} />
                </div>

                {/* Right Column: Calendar & Consultation Board */}
                <div className="lg:col-span-2 space-y-6">
                    <StudentAttendanceCalendar
                        studentId={student.id}
                        enrollments={visibleEnrollments.map((env) => {
                            const chainInfo = chainMapByEnr.get(env.id);
                            return {
                                id: env.id,
                                subjectName: env.subjectName,
                                instructorName: env.instructor.name,
                                startDate: env.startDate ? extractDateYmd(env.startDate) : null,
                                remainingSessions: chainInfo
                                    ? chainInfo.currentRemainingSessions
                                    : env.carryOverSessions || 0
                            };
                        })}
                        canEdit={canEditAttendance && (isOwner || role === 'ADMIN' || (isInstructor && visibleEnrollments.length > 0))}
                    />
                    <StudentConsultationBoard
                        studentId={student.id}
                        currentUserId={session.user.id}
                        currentUserRole={role}
                        canEdit={canEdit}
                    />
                </div>
            </div>
        </div>
    );
}
