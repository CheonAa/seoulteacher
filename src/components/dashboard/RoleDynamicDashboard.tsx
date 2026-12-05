import { getServerSession } from "next-auth/next";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import { prisma } from "@/lib/prisma";
import { extractDateYmd, getUtcDayBounds, getUtcMonthBounds } from "@/lib/attendanceDate";
import { computeEnrollmentBillingChain } from "@/lib/depositBillingSync";
import { DEFAULT_MENU_ITEMS, MenuKey, StaffRole } from "@/lib/menuConfig";
import { getAllowedMenuSetForRole } from "@/lib/menuConfigServer";
import Link from "next/link";
import {
    Users,
    FileUser,
    Calendar,
    CalendarDays,
    AlertCircle,
    DollarSign,
    Calculator,
    BookOpen,
    Megaphone,
    ScanLine,
    Settings,
    ShieldCheck,
    ClipboardList,
    CreditCard
} from "lucide-react";
import DashboardShuttleSchedule from "@/components/dashboard/DashboardShuttleSchedule";
import InstructorSalaryChart from "@/components/dashboard/InstructorSalaryChart";
import ManualHelpButton from "@/components/manual/ManualHelpButton";

const MENU_HREF_BY_KEY: Record<MenuKey, (role: StaffRole) => string> = {
    dashboard: (r) => `/${r.toLowerCase()}`,
    courses: () => "/admin/courses",
    users: () => "/owner/users",
    notices: () => "/admin/notices",
    students: () => "/admin/students",
    attendance: (r) => (r === "INSTRUCTOR" ? "/instructor/attendance" : "/admin/attendance"),
    billing: () => "/admin/billing",
    instructors: () => "/admin/instructors",
    owner_payroll: () => "/owner/payroll",
    instructor_payroll: () => "/instructor/payroll",
    scanner: () => "/scanner",
    shuttles: () => "/shuttles",
    settings: () => "/owner/settings"
};

export default async function RoleDynamicDashboard({
    dashboardRole
}: {
    dashboardRole: StaffRole;
}) {
    const session = await getServerSession(authOptions);
    if (!session?.user?.email) {
        return <div className="p-8 text-center text-slate-500">로그인이 필요합니다.</div>;
    }

    const currentUser = await prisma.user.findUnique({
        where: { email: session.user.email },
        include: { instructorProfile: true }
    });

    if (!currentUser) {
        return <div className="p-8 text-center text-slate-500">사용자 정보를 찾을 수 없습니다.</div>;
    }

    const role = (currentUser.role as StaffRole) || dashboardRole;
    const isInstructor = role === "INSTRUCTOR";
    const allowed = await getAllowedMenuSetForRole(role);

    const roleTitleMap: Record<StaffRole, string> = {
        OWNER: "대표원장(Owner) 대시보드",
        ADMIN: "관리자(Admin) 대시보드",
        INSTRUCTOR: "강사(Instructor) 대시보드"
    };

    // 대시보드 메뉴 자체가 체크 해제된 경우 허용된 다른 메뉴 바로가기 안내 표시
    if (!allowed.has("dashboard")) {
        const enabledOtherMenus = DEFAULT_MENU_ITEMS.filter(
            (m) => m.key !== "dashboard" && allowed.has(m.key)
        );

        return (
            <div className="max-w-3xl mx-auto mt-8 bg-white rounded-xl shadow-sm border border-slate-200 p-8 text-center space-y-4">
                <ShieldCheck className="w-10 h-10 text-blue-600 mx-auto" />
                <h1 className="text-xl font-bold text-slate-900">
                    현재 역할의 메인 대시보드 표시가 해제되어 있습니다.
                </h1>
                <p className="text-sm text-slate-500">
                    아래 활성화된 메뉴 또는 왼쪽 사이드바에서 업무 화면으로 바로 이동하실 수 있습니다.
                </p>
                {enabledOtherMenus.length > 0 && (
                    <div className="flex flex-wrap justify-center gap-2 pt-2">
                        {enabledOtherMenus.map((m) => (
                            <Link
                                key={m.key}
                                href={MENU_HREF_BY_KEY[m.key](role)}
                                className="px-4 py-2 rounded-md text-xs font-semibold bg-blue-50 text-blue-700 border border-blue-200 hover:bg-blue-100 transition-colors"
                            >
                                {m.label} 바로가기
                            </Link>
                        ))}
                    </div>
                )}
            </div>
        );
    }

    const showStudents = allowed.has("students");
    const showAttendance = allowed.has("attendance");
    const showBilling = allowed.has("billing");
    const showInstructors = allowed.has("instructors");
    const showUsers = allowed.has("users");
    const showCourses = allowed.has("courses");
    const showNotices = allowed.has("notices");
    const showOwnerPayroll = allowed.has("owner_payroll");
    const showInstructorPayroll = allowed.has("instructor_payroll");
    const showScanner = allowed.has("scanner");
    const showShuttles = allowed.has("shuttles");
    const showSettings = allowed.has("settings");

    const now = new Date();
    const currentYear = now.getFullYear();
    const currentMonth = now.getMonth() + 1;
    const todayYmd = extractDateYmd(now);
    const { start: dayStart, end: dayEnd } = getUtcDayBounds(todayYmd);
    const { start: monthStart, end: monthEnd } = getUtcMonthBounds(currentYear, currentMonth);

    const needEnrollments = showStudents || showBilling || showAttendance;
    const needMonthAttendances =
        showAttendance || showOwnerPayroll || showInstructorPayroll || showStudents;

    const [
        totalStudentsCount,
        activeInstructorsCount,
        totalUsersCount,
        coursesCount,
        recentNotices,
        activeEnrollments,
        monthAttendances,
        todayAttendances
    ] = await Promise.all([
        showStudents && !isInstructor ? prisma.student.count() : Promise.resolve(0),
        showInstructors ? prisma.user.count({ where: { role: "INSTRUCTOR" } }) : Promise.resolve(0),
        showUsers ? prisma.user.count() : Promise.resolve(0),
        showCourses
            ? prisma.course.count({
                  where: isInstructor ? { instructorId: currentUser.id } : undefined
              })
            : Promise.resolve(0),
        showNotices
            ? prisma.notice.findMany({
                  take: 5,
                  orderBy: [{ isImportant: "desc" }, { createdAt: "desc" }],
                  select: {
                      id: true,
                      title: true,
                      isImportant: true,
                      createdAt: true,
                      author: { select: { name: true } }
                  }
              })
            : Promise.resolve([]),
        needEnrollments
            ? prisma.enrollment.findMany({
                  where: {
                      status: "ACTIVE",
                      ...(isInstructor ? { instructorId: currentUser.id } : {})
                  },
                  include: {
                      student: true,
                      instructor: { select: { id: true, name: true } },
                      monthlyBillings: true
                  },
                  orderBy: { student: { name: "asc" } }
              })
            : Promise.resolve([]),
        needMonthAttendances
            ? prisma.attendance.findMany({
                  where: {
                      ...(isInstructor ? { enrollment: { instructorId: currentUser.id } } : {}),
                      date: { gte: monthStart, lte: monthEnd },
                      status: { in: ["PRESENT", "EXCUSED"] }
                  },
                  include: {
                      enrollment: {
                          include: {
                              student: true,
                              instructor: { select: { id: true, name: true } }
                          }
                      }
                  },
                  orderBy: [{ date: "desc" }, { createdAt: "desc" }]
              })
            : Promise.resolve([]),
        showAttendance
            ? prisma.attendance.findMany({
                  where: {
                      ...(isInstructor ? { enrollment: { instructorId: currentUser.id } } : {}),
                      date: { gte: dayStart, lte: dayEnd },
                      status: { in: ["PRESENT", "EXCUSED"] }
                  },
                  include: {
                      enrollment: {
                          include: {
                              student: true,
                              instructor: { select: { id: true, name: true } }
                          }
                      }
                  },
                  orderBy: { createdAt: "desc" }
              })
            : Promise.resolve([])
    ]);

    // 수강생별 잔여 회차 및 미납 건수 집계
    const monthAttCountByEnr = new Map<string, number>();
    for (const att of monthAttendances) {
        monthAttCountByEnr.set(
            att.enrollmentId,
            (monthAttCountByEnr.get(att.enrollmentId) || 0) + 1
        );
    }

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
                school: enr.student.school,
                grade: enr.student.grade,
                instructorName: enr.instructor.name,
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

    const lowRemainingCount = studentRemainingRows.filter((r) => r.remainingSessions <= 1).length;
    const distinctAssignedStudentsCount = new Set(
        activeEnrollments.map((e) => e.studentId)
    ).size;

    // 전체 수업료 발생액 (owner_payroll 용) 및 개인 강사 급여 시뮬레이션 (instructor_payroll 용)
    let academyMonthTuitionVND = 0;
    let myMonthTuitionVND = 0;
    for (const att of monthAttendances) {
        const fee = att.enrollment.feePerSession || 0;
        academyMonthTuitionVND += fee;
        if (att.enrollment.instructorId === currentUser.id) {
            myMonthTuitionVND += fee;
        }
    }

    const profile = currentUser.instructorProfile;
    const baseRate = profile?.baseRate || 0.65;
    const instructorShareVND = myMonthTuitionVND * baseRate;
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
        <div className="space-y-6 print:space-y-0">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 print:hidden">
                <div>
                    <h1 className="text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
                        {roleTitleMap[role]}
                        <ManualHelpButton sectionId="dashboard" label="화면 안내" />
                    </h1>
                    <p className="text-sm text-slate-500 mt-1">
                        안녕하세요, <strong>{currentUser.name}</strong>님! 설정된 메뉴 권한에 따라 활성화된 요약 지표와 현황 보드가 표시됩니다.
                    </p>
                </div>
                {showSettings && role === "OWNER" && (
                    <Link
                        href="/owner/settings#menu-config"
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md text-xs font-semibold bg-white border border-slate-300 text-slate-700 hover:bg-slate-50 shadow-sm w-fit"
                    >
                        <Settings className="w-4 h-4 text-blue-600" />
                        메뉴 · 대시보드 노출 설정
                    </Link>
                )}
            </div>

            {/* 상단 기능별 요약 KPI 카드 영역 (체크된 메뉴만 노출) */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4 print:hidden">
                {showStudents && (
                    <div className="bg-white overflow-hidden shadow rounded-lg border border-slate-200 flex flex-col justify-between">
                        <div className="p-5 flex items-center">
                            <div className="flex-shrink-0">
                                <Users className="h-6 w-6 text-blue-600" />
                            </div>
                            <div className="ml-4 w-0 flex-1">
                                <dt className="text-xs font-medium text-slate-500 truncate">
                                    {isInstructor ? "담당 수강생" : "총 등록 학생"}
                                </dt>
                                <dd className="text-lg font-bold text-slate-900 mt-0.5">
                                    {isInstructor ? distinctAssignedStudentsCount : totalStudentsCount} 명
                                </dd>
                                <div className="text-xs text-amber-700 font-medium mt-0.5">
                                    잔여 1회 이하: {lowRemainingCount}과목
                                </div>
                            </div>
                        </div>
                        <div className="bg-slate-50 px-5 border-t border-slate-200 py-2.5 text-xs">
                            <Link
                                href="/admin/students"
                                className="font-semibold text-blue-700 hover:text-blue-900 hover:underline"
                            >
                                학생 관리 · 잔여회차 보기 →
                            </Link>
                        </div>
                    </div>
                )}

                {showAttendance && (
                    <div className="bg-white overflow-hidden shadow rounded-lg border border-slate-200 flex flex-col justify-between">
                        <div className="p-5 flex items-center">
                            <div className="flex-shrink-0">
                                <CalendarDays className="h-6 w-6 text-emerald-600" />
                            </div>
                            <div className="ml-4 w-0 flex-1">
                                <dt className="text-xs font-medium text-slate-500 truncate">
                                    출결 현황 ({currentMonth}월)
                                </dt>
                                <dd className="text-lg font-bold text-slate-900 mt-0.5">
                                    오늘 {todayAttendances.length}명 · 누적 {monthAttendances.length}회
                                </dd>
                            </div>
                        </div>
                        <div className="bg-slate-50 px-5 border-t border-slate-200 py-2.5 text-xs">
                            <Link
                                href={MENU_HREF_BY_KEY.attendance(role)}
                                className="font-semibold text-emerald-700 hover:text-emerald-900 hover:underline"
                            >
                                출결 대시보드 바로가기 →
                            </Link>
                        </div>
                    </div>
                )}

                {showBilling && (
                    <div className="bg-red-50/70 overflow-hidden shadow rounded-lg border border-red-200 flex flex-col justify-between">
                        <div className="p-5 flex items-center">
                            <div className="flex-shrink-0">
                                <AlertCircle className="h-6 w-6 text-red-600" />
                            </div>
                            <div className="ml-4 w-0 flex-1">
                                <dt className="text-xs font-medium text-red-800 truncate">
                                    미납 청구 · 회차 초과
                                </dt>
                                <dd className="text-lg font-bold text-red-900 mt-0.5">
                                    {unpaidCount} 건
                                </dd>
                            </div>
                        </div>
                        <div className="bg-red-100/80 px-5 border-t border-red-200 py-2.5 text-xs">
                            <Link
                                href="/admin/billing"
                                className="font-semibold text-red-800 hover:text-red-950 hover:underline"
                            >
                                수강료 · 월별 정산 관리 →
                            </Link>
                        </div>
                    </div>
                )}

                {showInstructors && (
                    <div className="bg-white overflow-hidden shadow rounded-lg border border-slate-200 flex flex-col justify-between">
                        <div className="p-5 flex items-center">
                            <div className="flex-shrink-0">
                                <FileUser className="h-6 w-6 text-indigo-600" />
                            </div>
                            <div className="ml-4 w-0 flex-1">
                                <dt className="text-xs font-medium text-slate-500 truncate">
                                    활동 강사 현황
                                </dt>
                                <dd className="text-lg font-bold text-slate-900 mt-0.5">
                                    {activeInstructorsCount} 명
                                </dd>
                            </div>
                        </div>
                        <div className="bg-slate-50 px-5 border-t border-slate-200 py-2.5 text-xs">
                            <Link
                                href="/admin/instructors"
                                className="font-semibold text-indigo-700 hover:text-indigo-900 hover:underline"
                            >
                                강사 관리 바로가기 →
                            </Link>
                        </div>
                    </div>
                )}

                {showOwnerPayroll && (
                    <div className="bg-blue-50/70 overflow-hidden shadow rounded-lg border border-blue-200 flex flex-col justify-between">
                        <div className="p-5 flex items-center">
                            <div className="flex-shrink-0">
                                <CreditCard className="h-6 w-6 text-blue-600" />
                            </div>
                            <div className="ml-4 w-0 flex-1">
                                <dt className="text-xs font-medium text-blue-800 truncate">
                                    {currentMonth}월 발생 수업료 총액
                                </dt>
                                <dd className="text-lg font-bold text-blue-950 mt-0.5">
                                    {academyMonthTuitionVND.toLocaleString()} ₫
                                </dd>
                            </div>
                        </div>
                        <div className="bg-blue-100/70 px-5 border-t border-blue-200 py-2.5 text-xs">
                            <Link
                                href="/owner/payroll"
                                className="font-semibold text-blue-800 hover:text-blue-950 hover:underline"
                            >
                                전체 급여 정산 바로가기 →
                            </Link>
                        </div>
                    </div>
                )}

                {showInstructorPayroll && (
                    <div className="bg-blue-50 overflow-hidden shadow rounded-lg border border-blue-200 flex flex-col justify-between">
                        <div className="p-5 flex items-center">
                            <div className="flex-shrink-0">
                                <DollarSign className="h-6 w-6 text-blue-600" />
                            </div>
                            <div className="ml-4 w-0 flex-1">
                                <dt className="text-xs font-medium text-blue-800 truncate">
                                    당월 예상 실수령액 (KRW)
                                </dt>
                                <dd className="text-lg font-bold text-blue-900 mt-0.5">
                                    ₩ {Math.floor(finalNetKRW).toLocaleString()}
                                </dd>
                            </div>
                        </div>
                        <div className="bg-blue-100/70 px-5 border-t border-blue-200 py-2.5 text-xs">
                            <Link
                                href="/instructor/payroll"
                                className="font-semibold text-blue-800 hover:text-blue-950 hover:underline"
                            >
                                급여 명세서 조회 →
                            </Link>
                        </div>
                    </div>
                )}

                {showUsers && (
                    <div className="bg-white overflow-hidden shadow rounded-lg border border-slate-200 flex flex-col justify-between">
                        <div className="p-5 flex items-center">
                            <div className="flex-shrink-0">
                                <ShieldCheck className="h-6 w-6 text-purple-600" />
                            </div>
                            <div className="ml-4 w-0 flex-1">
                                <dt className="text-xs font-medium text-slate-500 truncate">
                                    시스템 등록 사용자
                                </dt>
                                <dd className="text-lg font-bold text-slate-900 mt-0.5">
                                    {totalUsersCount} 계정
                                </dd>
                            </div>
                        </div>
                        <div className="bg-slate-50 px-5 border-t border-slate-200 py-2.5 text-xs">
                            <Link
                                href="/owner/users"
                                className="font-semibold text-purple-700 hover:text-purple-900 hover:underline"
                            >
                                사용자 관리 바로가기 →
                            </Link>
                        </div>
                    </div>
                )}

                {showCourses && (
                    <div className="bg-white overflow-hidden shadow rounded-lg border border-slate-200 flex flex-col justify-between">
                        <div className="p-5 flex items-center">
                            <div className="flex-shrink-0">
                                <BookOpen className="h-6 w-6 text-sky-600" />
                            </div>
                            <div className="ml-4 w-0 flex-1">
                                <dt className="text-xs font-medium text-slate-500 truncate">
                                    온라인 단과 과정
                                </dt>
                                <dd className="text-lg font-bold text-slate-900 mt-0.5">
                                    {coursesCount} 개 강좌
                                </dd>
                            </div>
                        </div>
                        <div className="bg-slate-50 px-5 border-t border-slate-200 py-2.5 text-xs">
                            <Link
                                href="/admin/courses"
                                className="font-semibold text-sky-700 hover:text-sky-900 hover:underline"
                            >
                                온라인 과정 관리 →
                            </Link>
                        </div>
                    </div>
                )}

                {showScanner && (
                    <div className="bg-white overflow-hidden shadow rounded-lg border border-slate-200 flex flex-col justify-between">
                        <div className="p-5 flex items-center">
                            <div className="flex-shrink-0">
                                <ScanLine className="h-6 w-6 text-teal-600" />
                            </div>
                            <div className="ml-4 w-0 flex-1">
                                <dt className="text-xs font-medium text-slate-500 truncate">
                                    QR · 번호 출석 체크
                                </dt>
                                <dd className="text-sm font-bold text-slate-900 mt-1">
                                    실시간 출석 스캐너
                                </dd>
                            </div>
                        </div>
                        <div className="bg-slate-50 px-5 border-t border-slate-200 py-2.5 text-xs">
                            <Link
                                href="/scanner"
                                className="font-semibold text-teal-700 hover:text-teal-900 hover:underline"
                            >
                                QR 출석 스캐너 열기 →
                            </Link>
                        </div>
                    </div>
                )}
            </div>

            {/* 학생 관리가 체크된 경우: 수강생 잔여 회차 현황 보드 */}
            {showStudents && (
                <div className="bg-white shadow rounded-lg border border-slate-200 overflow-hidden print:hidden">
                    <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-slate-50/70">
                        <div>
                            <h3 className="text-base font-bold text-slate-900">
                                {isInstructor
                                    ? "담당 수강생 잔여 회차 현황"
                                    : "전체 수강생 현재 잔여 회차 현황"}
                            </h3>
                            <p className="text-xs text-slate-500 mt-0.5">
                                잔여 회차 소진·임박 학생이 상단에 우선 표시됩니다.
                            </p>
                        </div>
                        <div className="flex items-center gap-3">
                            {showBilling && (
                                <Link
                                    href="/admin/billing"
                                    className="text-xs font-semibold text-indigo-600 hover:text-indigo-800 hover:underline"
                                >
                                    {role === "OWNER"
                                        ? "시작일·잔여회차 기준 설정 →"
                                        : "월별 정산 상세 보기 →"}
                                </Link>
                            )}
                            <Link
                                href="/admin/students"
                                className="text-xs font-semibold text-blue-600 hover:text-blue-800 hover:underline"
                            >
                                학생 목록 전체 보기 →
                            </Link>
                        </div>
                    </div>

                    {studentRemainingRows.length === 0 ? (
                        <div className="p-8 text-center text-sm text-slate-500">
                            등록된 활성 수강생이 없습니다.
                        </div>
                    ) : (
                        <div className="overflow-x-auto max-h-80 overflow-y-auto">
                            <table className="min-w-full divide-y divide-slate-200 text-sm">
                                <thead className="bg-slate-50 sticky top-0">
                                    <tr>
                                        <th className="px-5 py-2.5 text-left text-xs font-semibold text-slate-600">
                                            학생 이름
                                        </th>
                                        <th className="px-5 py-2.5 text-left text-xs font-semibold text-slate-600">
                                            수강 과목 {!isInstructor && "/ 담당 강사"}
                                        </th>
                                        <th className="px-5 py-2.5 text-center text-xs font-semibold text-slate-600">
                                            시작일
                                        </th>
                                        <th className="px-5 py-2.5 text-center text-xs font-semibold text-slate-600">
                                            이번 달 출석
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
                                                {(row.school || row.grade) && (
                                                    <span className="ml-2 text-xs text-slate-400">
                                                        {row.school || ""}{" "}
                                                        {row.grade ? `${row.grade}학년` : ""}
                                                    </span>
                                                )}
                                            </td>
                                            <td className="px-5 py-2.5 whitespace-nowrap text-slate-700">
                                                {row.subjectName}
                                                {!isInstructor && (
                                                    <span className="ml-1 text-xs text-slate-500">
                                                        ({row.instructorName})
                                                    </span>
                                                )}
                                            </td>
                                            <td className="px-5 py-2.5 whitespace-nowrap text-center text-xs font-mono text-slate-600">
                                                {row.startDate}
                                            </td>
                                            <td className="px-5 py-2.5 whitespace-nowrap text-center font-medium text-slate-700">
                                                {row.monthAttended}회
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
                    )}
                </div>
            )}

            {/* 급여 명세서(instructor_payroll)가 체크된 경우: 강사 급여 차트 및 시뮬레이션 */}
            {showInstructorPayroll && profile && (
                <div className="space-y-6 print:hidden">
                    <InstructorSalaryChart
                        totalTuitionVND={myMonthTuitionVND}
                        instructorShareVND={instructorShareVND}
                        insuranceFee={insuranceFee}
                        tax35Deduction={tax35Deduction}
                        remainingVND={remainingVND}
                        finalKRW={finalKRW}
                        transferFee={transferFee}
                        krwTax33={krwTax33}
                        finalNetKRW={finalNetKRW}
                    />

                    <div className="bg-white shadow rounded-lg border border-slate-200 overflow-hidden">
                        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
                            <div className="flex items-center space-x-2">
                                <Calculator className="h-5 w-5 text-slate-500" />
                                <h3 className="text-base font-bold text-slate-900">
                                    당월 예상 급여명세서 ({currentMonth}월)
                                </h3>
                            </div>
                            <Link
                                href="/instructor/payroll"
                                className="text-xs font-semibold text-blue-600 hover:underline"
                            >
                                정산 확정 명세서 보기 →
                            </Link>
                        </div>
                        <div className="p-5 text-sm space-y-2.5">
                            <div className="flex justify-between text-slate-600">
                                <span>발생 총 수업료 (VND)</span>
                                <span className="font-medium text-slate-900">
                                    {myMonthTuitionVND.toLocaleString()} ₫
                                </span>
                            </div>
                            <div className="flex justify-between text-slate-600 pb-2 border-b border-slate-100">
                                <span>계약 비율 ({Math.round(baseRate * 100)}%) 반영</span>
                                <span className="font-medium text-blue-600">
                                    {Math.floor(instructorShareVND).toLocaleString()} ₫
                                </span>
                            </div>
                            <div className="flex justify-between text-slate-500">
                                <span>보험료 및 3.5% 세금 공제 후 환전 대상 (VND)</span>
                                <span>{Math.floor(remainingVND).toLocaleString()} ₫</span>
                            </div>
                            <div className="flex justify-between items-center text-base font-bold text-slate-900 pt-2 border-t border-slate-100">
                                <span>최종 예상 실수령액 (환율 {exchangeRate} 기준)</span>
                                <span className="text-blue-600">
                                    ₩ {Math.floor(finalNetKRW).toLocaleString()}
                                </span>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* 출결 대시보드(attendance) 및 공지사항(notices) 체크 여부에 따른 하단 2열/단일열 보드 */}
            {(showAttendance || showNotices) && (
                <div
                    className={`grid grid-cols-1 ${
                        showAttendance && showNotices ? "lg:grid-cols-2" : ""
                    } gap-6 print:hidden`}
                >
                    {showAttendance && (
                        <div className="bg-white shadow rounded-lg border border-slate-200 overflow-hidden">
                            <div className="px-5 py-4 border-b border-slate-200 flex justify-between items-center bg-slate-50/70">
                                <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                                    <Calendar className="w-4 h-4 text-emerald-600" />
                                    {isInstructor
                                        ? `${currentMonth}월 최근 출결 내역`
                                        : `오늘의 출결 현황 (${todayYmd})`}
                                </h3>
                                <Link
                                    href={MENU_HREF_BY_KEY.attendance(role)}
                                    className="text-xs font-semibold text-blue-600 hover:underline"
                                >
                                    출결 보드 전체 보기 →
                                </Link>
                            </div>

                            {isInstructor ? (
                                monthAttendances.length === 0 ? (
                                    <div className="p-8 text-center text-sm text-slate-500">
                                        이번 달 출결 내역이 없습니다.
                                    </div>
                                ) : (
                                    <ul className="divide-y divide-slate-100 max-h-80 overflow-y-auto">
                                        {monthAttendances.slice(0, 20).map((att) => (
                                            <li
                                                key={att.id}
                                                className="px-5 py-3 hover:bg-slate-50 flex justify-between items-center"
                                            >
                                                <div>
                                                    <p className="text-sm font-semibold text-slate-900">
                                                        {att.enrollment.student.name} 학생
                                                    </p>
                                                    <p className="text-xs text-slate-500">
                                                        {att.enrollment.subjectName}
                                                    </p>
                                                </div>
                                                <div className="text-right">
                                                    <p className="text-xs font-mono text-slate-600">
                                                        {extractDateYmd(att.date)}
                                                    </p>
                                                    <p className="text-xs font-medium text-emerald-600">
                                                        출석 반영
                                                    </p>
                                                </div>
                                            </li>
                                        ))}
                                    </ul>
                                )
                            ) : todayAttendances.length === 0 ? (
                                <div className="p-8 text-center text-sm text-slate-500">
                                    <ClipboardList className="h-7 w-7 mx-auto text-slate-300 mb-2" />
                                    오늘 출석 체크된 학생이 없습니다.
                                </div>
                            ) : (
                                <div className="overflow-x-auto max-h-80 overflow-y-auto">
                                    <table className="min-w-full divide-y divide-slate-200 text-sm">
                                        <thead className="bg-slate-50 sticky top-0">
                                            <tr>
                                                <th className="px-4 py-2.5 text-left text-xs font-semibold text-slate-600">
                                                    학생
                                                </th>
                                                <th className="px-4 py-2.5 text-left text-xs font-semibold text-slate-600">
                                                    과목 / 강사
                                                </th>
                                                {showStudents && (
                                                    <th className="px-4 py-2.5 text-center text-xs font-semibold text-slate-600">
                                                        잔여회차
                                                    </th>
                                                )}
                                                <th className="px-4 py-2.5 text-right text-xs font-semibold text-slate-600">
                                                    방식
                                                </th>
                                            </tr>
                                        </thead>
                                        <tbody className="bg-white divide-y divide-slate-100">
                                            {todayAttendances.map((att) => {
                                                const rem =
                                                    enrollmentRemainingMap.get(att.enrollmentId) ?? 0;
                                                return (
                                                    <tr key={att.id} className="hover:bg-slate-50">
                                                        <td className="px-4 py-2.5 font-semibold text-slate-900 whitespace-nowrap">
                                                            {att.enrollment.student.name}
                                                        </td>
                                                        <td className="px-4 py-2.5 text-slate-600 whitespace-nowrap">
                                                            {att.enrollment.subjectName}{" "}
                                                            <span className="text-xs text-slate-400">
                                                                ({att.enrollment.instructor.name})
                                                            </span>
                                                        </td>
                                                        {showStudents && (
                                                            <td className="px-4 py-2.5 text-center whitespace-nowrap">
                                                                <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-blue-50 text-blue-700 border border-blue-200">
                                                                    잔여 {rem}회
                                                                </span>
                                                            </td>
                                                        )}
                                                        <td className="px-4 py-2.5 text-right text-xs text-slate-500 whitespace-nowrap">
                                                            {att.method === "QR_SCAN"
                                                                ? "QR 스캔"
                                                                : "일별 체크"}
                                                        </td>
                                                    </tr>
                                                );
                                            })}
                                        </tbody>
                                    </table>
                                </div>
                            )}
                        </div>
                    )}

                    {showNotices && (
                        <div className="bg-white shadow rounded-lg border border-slate-200 overflow-hidden">
                            <div className="px-5 py-4 border-b border-slate-200 flex justify-between items-center bg-slate-50/70">
                                <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                                    <Megaphone className="w-4 h-4 text-amber-600" />
                                    최근 공지사항
                                </h3>
                                <Link
                                    href="/admin/notices"
                                    className="text-xs font-semibold text-blue-600 hover:underline"
                                >
                                    공지사항 전체 보기 →
                                </Link>
                            </div>

                            {recentNotices.length === 0 ? (
                                <div className="p-8 text-center text-sm text-slate-500">
                                    등록된 공지사항이 없습니다.
                                </div>
                            ) : (
                                <ul className="divide-y divide-slate-100">
                                    {recentNotices.map((n) => (
                                        <li key={n.id} className="px-5 py-3 hover:bg-slate-50">
                                            <Link
                                                href={`/admin/notices/${n.id}`}
                                                className="flex items-center justify-between gap-3 group"
                                            >
                                                <div className="min-w-0 flex items-center gap-2">
                                                    {n.isImportant && (
                                                        <span className="px-1.5 py-0.5 text-[10px] font-bold rounded bg-red-100 text-red-700 shrink-0">
                                                            중요
                                                        </span>
                                                    )}
                                                    <span className="text-sm font-medium text-slate-800 group-hover:text-blue-600 truncate">
                                                        {n.title}
                                                    </span>
                                                </div>
                                                <span className="text-xs font-mono text-slate-400 shrink-0">
                                                    {extractDateYmd(n.createdAt)}
                                                </span>
                                            </Link>
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </div>
                    )}
                </div>
            )}

            {/* 차량 시간표(shuttles)가 체크된 경우에만 노출 */}
            {showShuttles && (
                <div className="h-[600px] print:h-auto print:block">
                    <DashboardShuttleSchedule />
                </div>
            )}
        </div>
    );
}
