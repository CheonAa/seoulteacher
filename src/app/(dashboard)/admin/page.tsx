import { getServerSession } from "next-auth/next";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import { prisma } from "@/lib/prisma";
import { extractDateYmd, getUtcDayBounds } from "@/lib/attendanceDate";
import { computeEnrollmentBillingChain } from "@/lib/depositBillingSync";
import { ClipboardList, AlertCircle, Calendar, Users } from "lucide-react";
import Link from "next/link";
import DashboardShuttleSchedule from "@/components/dashboard/DashboardShuttleSchedule";

export default async function AdminDashboard() {
    await getServerSession(authOptions);

    const todayYmd = extractDateYmd(new Date());
    const { start: dayStart, end: dayEnd } = getUtcDayBounds(todayYmd);

    const [todayAttendances, activeEnrollments] = await Promise.all([
        prisma.attendance.findMany({
            where: {
                date: {
                    gte: dayStart,
                    lte: dayEnd
                },
                status: { in: ["PRESENT", "EXCUSED"] }
            },
            include: {
                enrollment: {
                    include: {
                        student: true,
                        instructor: true
                    }
                }
            },
            orderBy: {
                createdAt: "desc"
            }
        }),
        prisma.enrollment.findMany({
            where: { status: "ACTIVE" },
            include: {
                student: true,
                instructor: { select: { id: true, name: true } },
                monthlyBillings: true
            },
            orderBy: { student: { name: "asc" } }
        })
    ]);

    const todayClassesCount = todayAttendances.length;

    const enrollmentRemainingMap = new Map<string, number>();
    let unpaidCount = 0;

    const studentRemainingRows = activeEnrollments
        .map((enr) => {
            const chainInfo = computeEnrollmentBillingChain(enr, enr.monthlyBillings);
            enrollmentRemainingMap.set(enr.id, chainInfo.currentRemainingSessions);

            for (const item of chainInfo.chain) {
                if (!item.isPaid && (item.targetSessions > 0 || item.effectiveRemaining < 0)) {
                    unpaidCount += 1;
                }
            }

            return {
                enrollmentId: enr.id,
                studentId: enr.student.id,
                studentName: enr.student.name,
                instructorName: enr.instructor.name,
                subjectName: enr.subjectName,
                startDate: enr.startDate ? extractDateYmd(enr.startDate) : "-",
                remainingSessions: chainInfo.currentRemainingSessions
            };
        })
        .sort((a, b) =>
            a.remainingSessions !== b.remainingSessions
                ? a.remainingSessions - b.remainingSessions
                : a.studentName.localeCompare(b.studentName, "ko")
        );

    const lowRemainingRows = studentRemainingRows.filter((r) => r.remainingSessions <= 1);

    return (
        <div className="space-y-6">
            <div className="flex items-center justify-between">
                <h1 className="text-2xl font-bold tracking-tight text-slate-900">
                    관리자(Admin) 대시보드
                </h1>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div className="bg-white overflow-hidden shadow rounded-lg border border-slate-200">
                    <div className="p-5 flex items-center">
                        <div className="flex-shrink-0">
                            <Calendar className="h-6 w-6 text-blue-600" />
                        </div>
                        <div className="ml-5 w-0 flex-1">
                            <dl>
                                <dt className="text-sm font-medium text-slate-500 truncate">
                                    오늘 출석 수강생
                                </dt>
                                <dd className="text-lg font-bold text-slate-900">
                                    {todayClassesCount} 명
                                </dd>
                            </dl>
                        </div>
                    </div>
                </div>

                <div className="bg-amber-50 overflow-hidden shadow rounded-lg border border-amber-200">
                    <div className="p-5 flex items-center">
                        <div className="flex-shrink-0">
                            <Users className="h-6 w-6 text-amber-600" />
                        </div>
                        <div className="ml-5 w-0 flex-1">
                            <dl>
                                <dt className="text-sm font-medium text-amber-800 truncate">
                                    잔여 회차 1회 이하 / 소진
                                </dt>
                                <dd className="text-lg font-bold text-amber-900">
                                    {lowRemainingRows.length} 명
                                </dd>
                            </dl>
                        </div>
                    </div>
                    <div className="bg-amber-100/70 px-5 border-t border-amber-200 py-2.5 text-xs">
                        <Link
                            href="/admin/students"
                            className="font-semibold text-amber-900 hover:underline"
                        >
                            전체 학생 잔여 회차 확인하기 →
                        </Link>
                    </div>
                </div>

                <div className="bg-red-50 overflow-hidden shadow rounded-lg border border-red-200">
                    <div className="p-5 flex items-center">
                        <div className="flex-shrink-0">
                            <AlertCircle className="h-6 w-6 text-red-600" />
                        </div>
                        <div className="ml-5 w-0 flex-1">
                            <dl>
                                <dt className="text-sm font-medium text-red-800 truncate">
                                    미납 청구 건수
                                </dt>
                                <dd className="text-lg font-bold text-red-900">
                                    {unpaidCount} 건
                                </dd>
                            </dl>
                        </div>
                    </div>
                    <div className="bg-red-100 px-5 border-t border-red-200 py-2.5 text-xs">
                        <Link
                            href="/admin/billing"
                            className="font-semibold text-red-800 hover:text-red-900 hover:underline"
                        >
                            청구 및 잔여 회차 정산 확인하기 →
                        </Link>
                    </div>
                </div>
            </div>

            {/* 수강생 잔여 회차 현황표 */}
            <div className="bg-white shadow rounded-lg border border-slate-200 overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-200 flex justify-between items-center bg-slate-50/70">
                    <div>
                        <h3 className="text-base font-bold text-slate-900">
                            수강생별 현재 잔여 회차 현황
                        </h3>
                        <p className="text-xs text-slate-500 mt-0.5">
                            잔여 회차 소진·임박 학생이 상단에 우선 표시됩니다.
                        </p>
                    </div>
                    <Link
                        href="/admin/billing"
                        className="text-xs font-semibold text-blue-600 hover:text-blue-800 hover:underline"
                    >
                        월별 정산 상세 보기 →
                    </Link>
                </div>
                <div className="overflow-x-auto max-h-80 overflow-y-auto">
                    <table className="min-w-full divide-y divide-slate-200 text-sm">
                        <thead className="bg-slate-50 sticky top-0">
                            <tr>
                                <th className="px-5 py-2.5 text-left text-xs font-semibold text-slate-600">
                                    학생 이름
                                </th>
                                <th className="px-5 py-2.5 text-left text-xs font-semibold text-slate-600">
                                    수강 과목 / 담당 강사
                                </th>
                                <th className="px-5 py-2.5 text-center text-xs font-semibold text-slate-600">
                                    시작일
                                </th>
                                <th className="px-5 py-2.5 text-center text-xs font-semibold text-blue-800">
                                    현재 잔여 회차
                                </th>
                            </tr>
                        </thead>
                        <tbody className="bg-white divide-y divide-slate-100">
                            {studentRemainingRows.map((row) => (
                                <tr key={row.enrollmentId} className="hover:bg-slate-50">
                                    <td className="px-5 py-2.5 whitespace-nowrap">
                                        <Link
                                            href={`/admin/students/${row.studentId}`}
                                            className="font-semibold text-blue-600 hover:text-blue-800 hover:underline"
                                        >
                                            {row.studentName}
                                        </Link>
                                    </td>
                                    <td className="px-5 py-2.5 whitespace-nowrap text-slate-700">
                                        {row.subjectName}{" "}
                                        <span className="text-xs text-slate-500">
                                            ({row.instructorName})
                                        </span>
                                    </td>
                                    <td className="px-5 py-2.5 whitespace-nowrap text-center text-xs font-mono text-slate-600">
                                        {row.startDate}
                                    </td>
                                    <td className="px-5 py-2.5 whitespace-nowrap text-center">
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
            </div>

            {/* Today's check-in */}
            <div className="bg-white shadow rounded-lg border border-slate-200 overflow-hidden">
                <div className="px-4 py-5 sm:px-6 border-b border-slate-200 flex justify-between items-center">
                    <h3 className="text-lg leading-6 font-medium text-slate-900">
                        오늘의 출결 현황 ({todayYmd})
                    </h3>
                </div>

                {todayAttendances.length === 0 ? (
                    <div className="p-4 bg-slate-50 text-center text-sm text-slate-500 py-8">
                        <ClipboardList className="h-8 w-8 mx-auto text-slate-400 mb-2" />
                        <span>오늘 출석 체크된 학생이 없습니다.</span>
                    </div>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="min-w-full divide-y divide-slate-200">
                            <thead className="bg-slate-50">
                                <tr>
                                    <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase tracking-wider">
                                        학생 이름
                                    </th>
                                    <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase tracking-wider">
                                        수강 과목
                                    </th>
                                    <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase tracking-wider">
                                        담당 강사
                                    </th>
                                    <th className="px-6 py-3 text-center text-xs font-medium text-slate-500 uppercase tracking-wider">
                                        현재 잔여 회차
                                    </th>
                                    <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase tracking-wider">
                                        체크 방식
                                    </th>
                                </tr>
                            </thead>
                            <tbody className="bg-white divide-y divide-slate-200">
                                {todayAttendances.map((att) => {
                                    const rem =
                                        enrollmentRemainingMap.get(att.enrollmentId) ?? 0;
                                    return (
                                        <tr key={att.id} className="hover:bg-slate-50">
                                            <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-slate-900">
                                                {att.enrollment.student.name}
                                            </td>
                                            <td className="px-6 py-4 whitespace-nowrap text-sm text-slate-500">
                                                {att.enrollment.subjectName}
                                            </td>
                                            <td className="px-6 py-4 whitespace-nowrap text-sm text-slate-500">
                                                {att.enrollment.instructor.name}
                                            </td>
                                            <td className="px-6 py-4 whitespace-nowrap text-center">
                                                <span
                                                    className={`px-2 py-0.5 rounded-full text-xs font-bold border ${
                                                        rem >= 2
                                                            ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                                            : rem === 1
                                                            ? "bg-amber-50 text-amber-700 border-amber-200"
                                                            : "bg-red-50 text-red-700 border-red-200"
                                                    }`}
                                                >
                                                    잔여 {rem}회
                                                </span>
                                            </td>
                                            <td className="px-6 py-4 whitespace-nowrap text-sm text-slate-500">
                                                <span
                                                    className={`px-2 inline-flex text-xs leading-5 font-semibold rounded-full ${
                                                        att.method === "QR_SCAN"
                                                            ? "bg-green-100 text-green-800"
                                                            : "bg-slate-100 text-slate-800"
                                                    }`}
                                                >
                                                    {att.method === "QR_SCAN"
                                                        ? "QR 스캔"
                                                        : "일별 체크"}
                                                </span>
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>

            <div className="h-[600px]">
                <DashboardShuttleSchedule />
            </div>
        </div>
    );
}
