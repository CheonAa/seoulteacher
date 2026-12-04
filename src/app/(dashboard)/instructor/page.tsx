import { getServerSession } from "next-auth/next";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import { prisma } from "@/lib/prisma";
import { extractDateYmd, getUtcMonthBounds } from "@/lib/attendanceDate";
import { computeEnrollmentBillingChain } from "@/lib/depositBillingSync";
import { UserCheck, CalendarDays, DollarSign, Calculator, Users } from "lucide-react";
import Link from "next/link";
import DashboardShuttleSchedule from "@/components/dashboard/DashboardShuttleSchedule";
import InstructorSalaryChart from "@/components/dashboard/InstructorSalaryChart";

export default async function InstructorDashboard() {
    const session = await getServerSession(authOptions);

    if (!session?.user?.email) return <div>Access Denied</div>;

    const user = await prisma.user.findUnique({
        where: { email: session.user.email },
        include: { instructorProfile: true }
    });

    if (!user || user.role !== "INSTRUCTOR") return <div>Access Denied</div>;

    const currentMonth = new Date().getMonth() + 1;
    const currentYear = new Date().getFullYear();
    const { start: startOfMonth, end: endOfMonth } = getUtcMonthBounds(currentYear, currentMonth);

    const [enrollments, attendances] = await Promise.all([
        prisma.enrollment.findMany({
            where: { instructorId: user.id, status: "ACTIVE" },
            include: {
                student: true,
                monthlyBillings: true
            },
            orderBy: { student: { name: "asc" } }
        }),
        prisma.attendance.findMany({
            where: {
                enrollment: { instructorId: user.id },
                date: { gte: startOfMonth, lte: endOfMonth },
                status: { in: ["PRESENT", "EXCUSED"] }
            },
            include: { enrollment: { include: { student: true } } },
            orderBy: { date: "desc" }
        })
    ]);

    const monthAttCountByEnr = new Map<string, number>();
    for (const att of attendances) {
        monthAttCountByEnr.set(
            att.enrollmentId,
            (monthAttCountByEnr.get(att.enrollmentId) || 0) + 1
        );
    }

    const studentRemainingRows = enrollments
        .map((enr) => {
            const chainInfo = computeEnrollmentBillingChain(enr, enr.monthlyBillings);
            return {
                enrollmentId: enr.id,
                studentId: enr.student.id,
                studentName: enr.student.name,
                school: enr.student.school,
                grade: enr.student.grade,
                subjectName: enr.subjectName,
                startDate: enr.startDate ? extractDateYmd(enr.startDate) : "-",
                monthAttended: monthAttCountByEnr.get(enr.id) || 0,
                remainingSessions: chainInfo.currentRemainingSessions
            };
        })
        .sort((a, b) =>
            a.remainingSessions !== b.remainingSessions
                ? a.remainingSessions - b.remainingSessions
                : a.studentName.localeCompare(b.studentName, "ko")
        );

    const lowRemainingCount = studentRemainingRows.filter(
        (r) => r.remainingSessions <= 1
    ).length;

    const profile = user.instructorProfile;
    let totalTuitionVND = 0;

    attendances.forEach((att) => {
        totalTuitionVND += att.enrollment.feePerSession;
    });

    const baseRate = profile?.baseRate || 0.65;
    const instructorShareVND = totalTuitionVND * baseRate;
    const insuranceFee = profile?.insuranceFee || 0;

    const taxableVND = Math.max(0, instructorShareVND - insuranceFee);
    const tax35Deduction = taxableVND * 0.035;
    const remainingVND = taxableVND - tax35Deduction;

    const exchangeRate = 18.5;
    const transferFee = 5000;

    const finalKRW = remainingVND / exchangeRate;
    const krwAfterTransferFee = Math.max(0, finalKRW - transferFee);
    const krwTax33 = krwAfterTransferFee * 0.033;
    const finalNetKRW = Math.max(0, krwAfterTransferFee - krwTax33);

    return (
        <div className="space-y-6">
            <div className="flex items-center justify-between">
                <div>
                    <h1 className="text-2xl font-bold tracking-tight text-slate-900">
                        강사 대시보드
                    </h1>
                    <p className="text-slate-500 mt-1">
                        이번 달({currentMonth}월) 담당 수강생 잔여 회차, 출결 및 예상 급여 현황입니다.
                    </p>
                </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
                <div className="bg-white overflow-hidden shadow rounded-lg border border-slate-200">
                    <div className="p-5 flex items-center">
                        <div className="flex-shrink-0">
                            <UserCheck className="h-6 w-6 text-blue-600" />
                        </div>
                        <div className="ml-5 w-0 flex-1">
                            <dl>
                                <dt className="text-sm font-medium text-slate-500 truncate">
                                    담당 수강생
                                </dt>
                                <dd className="text-lg font-bold text-slate-900">
                                    {enrollments.length} 명
                                </dd>
                            </dl>
                        </div>
                    </div>
                </div>

                <div className="bg-amber-50/70 overflow-hidden shadow rounded-lg border border-amber-200">
                    <div className="p-5 flex items-center">
                        <div className="flex-shrink-0">
                            <Users className="h-6 w-6 text-amber-600" />
                        </div>
                        <div className="ml-5 w-0 flex-1">
                            <dl>
                                <dt className="text-sm font-medium text-amber-800 truncate">
                                    잔여 1회 이하 / 소진
                                </dt>
                                <dd className="text-lg font-bold text-amber-900">
                                    {lowRemainingCount} 명
                                </dd>
                            </dl>
                        </div>
                    </div>
                </div>

                <div className="bg-white overflow-hidden shadow rounded-lg border border-slate-200">
                    <div className="p-5 flex items-center">
                        <div className="flex-shrink-0">
                            <CalendarDays className="h-6 w-6 text-emerald-600" />
                        </div>
                        <div className="ml-5 w-0 flex-1">
                            <dl>
                                <dt className="text-sm font-medium text-slate-500 truncate">
                                    이번 달 누적 출석
                                </dt>
                                <dd className="text-lg font-bold text-slate-900">
                                    {attendances.length} 회차
                                </dd>
                            </dl>
                        </div>
                    </div>
                </div>

                <div className="bg-blue-50 overflow-hidden shadow rounded-lg border border-blue-200">
                    <div className="p-5 flex items-center">
                        <div className="flex-shrink-0">
                            <DollarSign className="h-6 w-6 text-blue-600" />
                        </div>
                        <div className="ml-5 w-0 flex-1">
                            <dl>
                                <dt className="text-sm font-medium text-blue-800 truncate">
                                    예상 실수령액 (KRW)
                                </dt>
                                <dd className="text-xl font-bold text-blue-900">
                                    ₩ {Math.floor(finalNetKRW).toLocaleString()}
                                </dd>
                            </dl>
                        </div>
                    </div>
                </div>
            </div>

            {/* 담당 수강생 잔여 회차 현황표 */}
            <div className="bg-white shadow rounded-lg border border-slate-200 overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-slate-50/70">
                    <div>
                        <h3 className="text-base font-bold text-slate-900">
                            담당 수강생 잔여 회차 현황
                        </h3>
                        <p className="text-xs text-slate-500 mt-0.5">
                            잔여 회차가 적은 학생 순으로 표시됩니다.
                        </p>
                    </div>
                    <Link
                        href="/instructor/attendance"
                        className="text-xs font-semibold text-blue-600 hover:text-blue-800 hover:underline"
                    >
                        일별 출결 체크 보드로 이동 →
                    </Link>
                </div>

                {studentRemainingRows.length === 0 ? (
                    <div className="p-8 text-center text-sm text-slate-500">
                        현재 배정된 활성 수강생이 없습니다.
                    </div>
                ) : (
                    <div className="overflow-x-auto max-h-96 overflow-y-auto">
                        <table className="min-w-full divide-y divide-slate-200 text-sm">
                            <thead className="bg-slate-50 sticky top-0">
                                <tr>
                                    <th className="px-5 py-3 text-left text-xs font-semibold text-slate-600">
                                        학생 이름
                                    </th>
                                    <th className="px-5 py-3 text-left text-xs font-semibold text-slate-600">
                                        수강 과목
                                    </th>
                                    <th className="px-5 py-3 text-center text-xs font-semibold text-slate-600">
                                        시작일
                                    </th>
                                    <th className="px-5 py-3 text-center text-xs font-semibold text-slate-600">
                                        이번 달 출석
                                    </th>
                                    <th className="px-5 py-3 text-center text-xs font-semibold text-blue-800">
                                        현재 잔여 회차
                                    </th>
                                </tr>
                            </thead>
                            <tbody className="bg-white divide-y divide-slate-100">
                                {studentRemainingRows.map((row) => (
                                    <tr key={row.enrollmentId} className="hover:bg-slate-50">
                                        <td className="px-5 py-3 whitespace-nowrap">
                                            <Link
                                                href={`/admin/students/${row.studentId}`}
                                                className="font-semibold text-blue-600 hover:text-blue-800 hover:underline"
                                            >
                                                {row.studentName}
                                            </Link>
                                            {(row.school || row.grade) && (
                                                <span className="ml-2 text-xs text-slate-400">
                                                    {row.school || ""}{" "}
                                                    {row.grade ? `${row.grade}학년` : ""}
                                                </span>
                                            )}
                                        </td>
                                        <td className="px-5 py-3 whitespace-nowrap text-slate-700">
                                            {row.subjectName}
                                        </td>
                                        <td className="px-5 py-3 whitespace-nowrap text-center text-xs font-mono text-slate-600">
                                            {row.startDate}
                                        </td>
                                        <td className="px-5 py-3 whitespace-nowrap text-center font-medium text-slate-700">
                                            {row.monthAttended}회
                                        </td>
                                        <td className="px-5 py-3 whitespace-nowrap text-center">
                                            <span
                                                className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold border ${
                                                    row.remainingSessions >= 2
                                                        ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                                        : row.remainingSessions === 1
                                                        ? "bg-amber-50 text-amber-700 border-amber-200"
                                                        : "bg-red-50 text-red-700 border-red-200"
                                                }`}
                                            >
                                                잔여 {row.remainingSessions}회
                                            </span>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>

            <InstructorSalaryChart
                totalTuitionVND={totalTuitionVND}
                instructorShareVND={instructorShareVND}
                insuranceFee={insuranceFee}
                tax35Deduction={tax35Deduction}
                remainingVND={remainingVND}
                finalKRW={finalKRW}
                transferFee={transferFee}
                krwTax33={krwTax33}
                finalNetKRW={finalNetKRW}
            />

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="bg-white shadow rounded-lg border border-slate-200 overflow-hidden">
                    <div className="px-4 py-5 sm:px-6 border-b border-slate-200 flex items-center space-x-2">
                        <Calculator className="h-5 w-5 text-slate-500" />
                        <h3 className="text-lg leading-6 font-medium text-slate-900">
                            당월 예상 급여명세서
                        </h3>
                    </div>
                    <div className="px-5 py-5 text-sm">
                        <div className="space-y-3">
                            <div className="flex justify-between text-slate-600">
                                <span>발생 총 수업료 (VND)</span>
                                <span className="font-medium text-slate-900">
                                    {totalTuitionVND.toLocaleString()} ₫
                                </span>
                            </div>
                            <div className="flex justify-between text-slate-600 pb-2 border-b border-slate-100">
                                <span>계약 비율 ({baseRate * 100}%) 반영</span>
                                <span className="font-medium text-blue-600">
                                    {instructorShareVND.toLocaleString()} ₫
                                </span>
                            </div>

                            <div className="flex justify-between text-slate-500">
                                <span>보험료 공제</span>
                                <span>- {insuranceFee.toLocaleString()} ₫</span>
                            </div>
                            <div className="flex justify-between text-slate-500 pb-2 border-b border-slate-100">
                                <span>베트남 소득세 (3.5%) 공제</span>
                                <span>- {Math.floor(tax35Deduction).toLocaleString()} ₫</span>
                            </div>

                            <div className="flex justify-between font-medium text-slate-800 pb-2 border-b border-slate-100">
                                <span>환전 대상 금액 (VND)</span>
                                <span>{Math.floor(remainingVND).toLocaleString()} ₫</span>
                            </div>

                            <div className="flex justify-between text-slate-500 mt-4">
                                <span>적용 환율 (예상치)</span>
                                <span>1 KRW = {exchangeRate} VND</span>
                            </div>
                            <div className="flex justify-between text-slate-500">
                                <span>환전 금액 (KRW)</span>
                                <span>₩ {Math.floor(finalKRW).toLocaleString()}</span>
                            </div>
                            <div className="flex justify-between text-slate-500">
                                <span>해외 송금 수수료</span>
                                <span>- ₩ {transferFee.toLocaleString()}</span>
                            </div>
                            <div className="flex justify-between text-slate-500 pb-2 border-b border-slate-100">
                                <span>한국 원천징수 (3.3%)</span>
                                <span>- ₩ {Math.floor(krwTax33).toLocaleString()}</span>
                            </div>
                            <div className="flex justify-between items-center text-lg font-bold text-slate-900 mt-4 pt-2">
                                <span>최종 예상 실수령액</span>
                                <span className="text-blue-600">
                                    ₩ {Math.floor(finalNetKRW).toLocaleString()}
                                </span>
                            </div>
                        </div>
                    </div>
                </div>

                <div className="bg-white shadow rounded-lg border border-slate-200 overflow-hidden">
                    <div className="px-4 py-5 sm:px-6 border-b border-slate-200">
                        <h3 className="text-lg leading-6 font-medium text-slate-900">
                            최근 출결 내역
                        </h3>
                    </div>
                    {attendances.length === 0 ? (
                        <div className="p-4 bg-slate-50 text-center text-sm text-slate-500 py-12 h-64 flex flex-col items-center justify-center">
                            <p>이번 달 출결 내역이 없습니다.</p>
                        </div>
                    ) : (
                        <ul className="divide-y divide-slate-200 max-h-96 overflow-y-auto">
                            {attendances.map((att) => (
                                <li key={att.id} className="p-4 hover:bg-slate-50">
                                    <div className="flex justify-between">
                                        <div>
                                            <p className="text-sm font-medium text-slate-900">
                                                {att.enrollment.student.name} 학생
                                            </p>
                                            <p className="text-xs text-slate-500">
                                                {att.enrollment.subjectName} ·{" "}
                                                {att.method === "QR_SCAN" ? "QR 스캔" : "일별 체크"}
                                            </p>
                                        </div>
                                        <div className="text-right">
                                            <p className="text-sm text-slate-600 font-mono">
                                                {extractDateYmd(att.date)}
                                            </p>
                                            <p className="text-xs text-green-600">출석 반영</p>
                                        </div>
                                    </div>
                                </li>
                            ))}
                        </ul>
                    )}
                </div>
            </div>

            <div className="h-[600px]">
                <DashboardShuttleSchedule />
            </div>
        </div>
    );
}
