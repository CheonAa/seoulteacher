"use client";

import { useSession, signOut } from "next-auth/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
    LayoutDashboard,
    Users,
    CalendarCheck,
    CreditCard,
    LogOut,
    Menu,
    Settings,
    Bus,
    Megaphone,
    ScanLine,
    BookOpen,
    SlidersHorizontal,
    Eye,
    BookMarked,
    KeyRound
} from "lucide-react";
import { useState, useEffect, useCallback } from "react";
import clsx from "clsx";
import {
    MenuConfigItem,
    MenuKey,
    SIDEBAR_CONFIG_SETTING_KEY,
    cloneDefaultMenuItems,
    isMenuAllowedForRole,
    isMenuEditableForRole,
    parseSidebarMenuConfig
} from "@/lib/menuConfig";
import { MenuPermissionProvider } from "@/lib/MenuPermissionContext";
import {
    INSTRUCTOR_MANUAL_SETTING_KEY,
    InstructorManualData,
    cloneDefaultInstructorManual,
    parseInstructorManualConfig
} from "@/lib/instructorManual";
import {
    InstructorManualProvider,
    useInstructorManual
} from "@/lib/InstructorManualContext";
import ManualHelpButton from "@/components/manual/ManualHelpButton";
import ManualHelpPopupModal from "@/components/manual/ManualHelpPopupModal";
import InstructorManualDrawer from "@/components/manual/InstructorManualDrawer";
import InstructorManualEditorModal from "@/components/manual/InstructorManualEditorModal";
import ChangePasswordModal from "@/components/ChangePasswordModal";

function resolveMenuKeyFromPathname(pathname: string): MenuKey | null {
    if (pathname.startsWith("/admin/courses")) return "courses";
    if (pathname.startsWith("/owner/users")) return "users";
    if (pathname.startsWith("/admin/notices")) return "notices";
    if (pathname.startsWith("/admin/students")) return "students";
    if (pathname.startsWith("/admin/attendance") || pathname.startsWith("/instructor/attendance")) {
        return "attendance";
    }
    if (pathname.startsWith("/admin/billing")) return "billing";
    if (pathname.startsWith("/admin/instructors")) return "instructors";
    if (pathname.startsWith("/owner/payroll")) return "owner_payroll";
    if (pathname.startsWith("/instructor/payroll")) return "instructor_payroll";
    if (pathname.startsWith("/scanner")) return "scanner";
    if (pathname.startsWith("/shuttles") || pathname.startsWith("/admin/shuttles")) return "shuttles";
    if (pathname.startsWith("/owner/settings")) return "settings";
    if (pathname === "/owner" || pathname === "/admin" || pathname === "/instructor") {
        return "dashboard";
    }
    return null;
}

function HeaderManualToggleButton({ role }: { role: string }) {
    const { isDrawerOpen, openDrawer, closeDrawer } = useInstructorManual();
    const isStaff = role === "INSTRUCTOR" || role === "OWNER" || role === "ADMIN";
    if (!isStaff) return null;

    return (
        <button
            type="button"
            onClick={() => (isDrawerOpen ? closeDrawer() : openDrawer())}
            title="현재 화면 옆에 강사 매뉴얼 설명서 열기"
            className={clsx(
                "inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold border transition-colors",
                isDrawerOpen
                    ? "bg-blue-900 text-white border-blue-900 shadow-xs"
                    : role === "INSTRUCTOR"
                    ? "bg-amber-50 hover:bg-amber-100 text-amber-900 border-amber-300 shadow-xs"
                    : "bg-slate-100 hover:bg-blue-50 text-slate-700 hover:text-blue-800 border-slate-300"
            )}
        >
            <BookMarked className="w-3.5 h-3.5" />
            <span>강사 설명서</span>
        </button>
    );
}

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
    const { data: session, status } = useSession();
    const pathname = usePathname();
    const [isSidebarOpen, setIsSidebarOpen] = useState(false);
    const [isPasswordModalOpen, setIsPasswordModalOpen] = useState(false);

    // System Settings State
    const [dashboardLogoUrl, setDashboardLogoUrl] = useState<string | null>(null);
    const [siteName, setSiteName] = useState<string>("SeoulTeacher");
    const [menuConfig, setMenuConfig] = useState<MenuConfigItem[]>(cloneDefaultMenuItems);
    const [manualConfig, setManualConfig] = useState<InstructorManualData>(
        cloneDefaultInstructorManual
    );
    const [settingsLoaded, setSettingsLoaded] = useState<boolean>(false);

    const loadSettings = useCallback(async () => {
        try {
            const res = await fetch("/api/settings", { cache: "no-store" });
            if (res.ok) {
                const data = await res.json();
                if (data.DASHBOARD_LOGO !== undefined) setDashboardLogoUrl(data.DASHBOARD_LOGO || null);
                if (data.SITE_NAME) setSiteName(data.SITE_NAME);
                setMenuConfig(parseSidebarMenuConfig(data[SIDEBAR_CONFIG_SETTING_KEY]));
                setManualConfig(parseInstructorManualConfig(data[INSTRUCTOR_MANUAL_SETTING_KEY]));
            }
        } catch (err) {
            console.error("Failed to load layout settings", err);
        } finally {
            setSettingsLoaded(true);
        }
    }, []);

    useEffect(() => {
        loadSettings();
        const handleMenuUpdate = () => {
            loadSettings();
        };
        window.addEventListener("sidebar-config-updated", handleMenuUpdate);
        return () => window.removeEventListener("sidebar-config-updated", handleMenuUpdate);
    }, [loadSettings]);

    if (status === "loading") {
        return <div className="h-screen w-full flex items-center justify-center text-blue-900">로딩 중...</div>;
    }

    const role = session?.user?.role || "GUEST";
    const isStaff = role === "OWNER" || role === "ADMIN" || role === "INSTRUCTOR";

    const navigation: {
        key?: MenuKey;
        name: string;
        href: string;
        icon: any;
        studentOnly?: boolean;
        excludeHelp?: boolean;
    }[] = [
        {
            key: "dashboard",
            name: "대시보드",
            href: role === "STUDENT" ? "/student/courses" : `/${role.toLowerCase()}`,
            icon: LayoutDashboard
        },
        {
            name: "나의 강의실",
            href: "/student/courses",
            icon: BookOpen,
            studentOnly: true
        },
        { key: "courses", name: "온라인 과정 관리", href: "/admin/courses", icon: BookOpen },
        { key: "users", name: "사용자 관리", href: "/owner/users", icon: Users, excludeHelp: true },
        { key: "notices", name: "공지사항", href: "/admin/notices", icon: Megaphone },
        { key: "students", name: "학생 관리", href: "/admin/students", icon: Users },
        { key: "attendance", name: "출결 대시보드", href: "/admin/attendance", icon: CalendarCheck },
        { key: "billing", name: "수강료 관리", href: "/admin/billing", icon: CreditCard },
        { key: "instructors", name: "강사 관리", href: "/admin/instructors", icon: Users, excludeHelp: true },
        { key: "owner_payroll", name: "전체 급여 정산", href: "/owner/payroll", icon: CreditCard, excludeHelp: true },
        { key: "instructor_payroll", name: "급여 명세서", href: "/instructor/payroll", icon: CreditCard, excludeHelp: true },
        { key: "scanner", name: "QR 출석 스캐너", href: "/scanner", icon: ScanLine },
        { key: "shuttles", name: "차량 시간표", href: "/shuttles", icon: Bus },
        { key: "settings", name: "시스템 설정", href: "/owner/settings", icon: Settings, excludeHelp: true }
    ];

    const filteredNav = navigation.filter((item) => {
        if (role === "STUDENT") {
            return item.studentOnly || item.key === "dashboard";
        }
        if (item.studentOnly) return false;
        if (!item.key) return false;
        return isMenuAllowedForRole(menuConfig, item.key, role);
    });

    const activeMenuKey = resolveMenuKeyFromPathname(pathname);
    const activeMenuDef = activeMenuKey
        ? menuConfig.find((m) => m.key === activeMenuKey)
        : undefined;
    const isCurrentPageViewOnly = Boolean(
        session &&
            role !== "STUDENT" &&
            activeMenuKey &&
            activeMenuDef &&
            !activeMenuDef.noEditMode &&
            isMenuAllowedForRole(menuConfig, activeMenuKey, role) &&
            !isMenuEditableForRole(menuConfig, activeMenuKey, role)
    );

    return (
        <MenuPermissionProvider menuConfig={menuConfig} role={role} loaded={settingsLoaded}>
            <InstructorManualProvider
                manual={manualConfig}
                onManualChange={setManualConfig}
                role={role}
            >
                <div className="flex h-screen bg-slate-50 print:h-auto print:block">
                    {/* Mobile sidebar backdrop */}
                    {session && isSidebarOpen && (
                        <div
                            className="fixed inset-0 z-20 bg-slate-900/50 lg:hidden"
                            onClick={() => setIsSidebarOpen(false)}
                        />
                    )}

                    {/* Sidebar */}
                    {session && (
                        <div
                            className={clsx(
                                "print:hidden",
                                "fixed inset-y-0 left-0 z-30 w-64 bg-blue-900 text-white transform transition-transform duration-200 ease-in-out lg:translate-x-0 lg:static lg:inset-0 flex flex-col",
                                isSidebarOpen ? "translate-x-0" : "-translate-x-full"
                            )}
                        >
                            <div className="flex h-16 shrink-0 items-center px-6 bg-blue-950 font-bold text-xl tracking-tight overflow-hidden">
                                {dashboardLogoUrl ? (
                                    /* eslint-disable-next-line @next/next/no-img-element */
                                    <img src={dashboardLogoUrl} alt={siteName} className="max-h-12 max-w-full object-contain" />
                                ) : (
                                    <span className="text-blue-200 truncate">{siteName || "SeoulTeacher"}</span>
                                )}
                            </div>

                            <nav className="mt-4 px-3 space-y-1 flex-1 overflow-y-auto pb-4">
                                {filteredNav.map((item) => {
                                    const isActive =
                                        pathname === item.href ||
                                        pathname.startsWith(item.href + "/") ||
                                        (item.key === "shuttles" && pathname.startsWith("/admin/shuttles")) ||
                                        (item.key === "attendance" && pathname.startsWith("/instructor/attendance"));
                                    const itemDef = item.key
                                        ? menuConfig.find((m) => m.key === item.key)
                                        : undefined;
                                    const isViewOnlyItem = Boolean(
                                        item.key &&
                                            itemDef &&
                                            !itemDef.noEditMode &&
                                            !isMenuEditableForRole(menuConfig, item.key, role)
                                    );

                                    return (
                                        <div
                                            key={item.name}
                                            className={clsx(
                                                "flex items-center justify-between px-3 py-2 text-sm font-medium rounded-md transition-colors gap-1.5",
                                                isActive
                                                    ? "bg-blue-800 text-white"
                                                    : "text-blue-100 hover:bg-blue-800 hover:text-white"
                                            )}
                                        >
                                            <Link
                                                href={item.href}
                                                onClick={() => setIsSidebarOpen(false)}
                                                className="flex items-center truncate flex-1 py-0.5"
                                            >
                                                <item.icon
                                                    className={clsx(
                                                        "mr-3 h-5 w-5 shrink-0",
                                                        isActive ? "text-blue-200" : "text-blue-300"
                                                    )}
                                                />
                                                <span className="truncate">{item.name}</span>
                                            </Link>

                                            <div className="flex items-center gap-1 shrink-0">
                                                {isViewOnlyItem && (
                                                    <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-blue-950/70 text-sky-200 border border-blue-700/80">
                                                        보기
                                                    </span>
                                                )}
                                                {isStaff && item.key && !item.excludeHelp && (
                                                    <ManualHelpButton
                                                        sectionId={item.key}
                                                        variant="sidebar"
                                                    />
                                                )}
                                            </div>
                                        </div>
                                    );
                                })}
                            </nav>

                            {/* 왼쪽 메뉴 하단 고정 영역: 전체 매뉴얼 + 비밀번호 변경 + (원장 전용) 권한 설정 */}
                            {isStaff && (
                                <div className="p-3 border-t border-blue-800 bg-blue-950/60 shrink-0 space-y-2">
                                    <Link
                                        href="/instructor/manual"
                                        onClick={() => setIsSidebarOpen(false)}
                                        className={clsx(
                                            "flex items-center justify-center gap-2 px-3 py-2 text-xs font-bold rounded-md transition-colors border",
                                            pathname === "/instructor/manual"
                                                ? "bg-amber-400 text-slate-950 border-amber-300 shadow-xs"
                                                : "bg-blue-900/90 hover:bg-blue-800 text-amber-200 border-blue-700"
                                        )}
                                    >
                                        <BookMarked className="w-3.5 h-3.5" />
                                        강사 전체 매뉴얼 보기
                                    </Link>

                                    <button
                                        type="button"
                                        onClick={() => {
                                            setIsSidebarOpen(false);
                                            setIsPasswordModalOpen(true);
                                        }}
                                        className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold rounded-md bg-blue-900/80 hover:bg-blue-800 text-blue-100 transition-colors border border-blue-700"
                                    >
                                        <KeyRound className="w-3.5 h-3.5" />
                                        내 비밀번호 변경
                                    </button>

                                    {role === "OWNER" && (
                                        <Link
                                            href="/owner/settings#menu-config"
                                            onClick={() => setIsSidebarOpen(false)}
                                            className="flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold rounded-md bg-blue-800/80 hover:bg-blue-700 text-blue-100 transition-colors border border-blue-700"
                                        >
                                            <SlidersHorizontal className="w-3.5 h-3.5" />
                                            좌측 메뉴 · 권한 설정
                                        </Link>
                                    )}
                                </div>
                            )}
                        </div>
                    )}

                    {/* Main Content */}
                    <div className="flex-1 flex flex-col min-w-0 overflow-hidden print:block print:overflow-visible">
                        {/* Header */}
                        <header className="print:hidden bg-white shadow-sm border-b border-slate-200 h-16 flex items-center justify-between px-4 sm:px-6 lg:px-8 gap-3">
                            {session ? (
                                <button
                                    className="text-slate-500 hover:text-slate-700 lg:hidden"
                                    onClick={() => setIsSidebarOpen(true)}
                                >
                                    <Menu className="h-6 w-6" />
                                </button>
                            ) : (
                                <Link href="/" className="text-sm font-semibold text-blue-900 hover:underline">
                                    🏠 홈으로
                                </Link>
                            )}

                            <div className="flex-1 flex items-center">
                                {isCurrentPageViewOnly && (
                                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-sky-50 text-sky-800 border border-sky-200">
                                        <Eye className="w-3.5 h-3.5 text-sky-600" />
                                        보기 전용 권한 (열람만 가능 · 수정 및 편집 제한됨)
                                    </span>
                                )}
                            </div>

                            <div className="flex items-center space-x-3">
                                {session ? (
                                    <>
                                        <div className="text-sm flex items-center gap-1.5">
                                            <span className="font-semibold text-slate-900">{session.user?.name}</span>
                                            <span className="text-xs px-2 py-0.5 rounded-full bg-blue-100 text-blue-800 font-medium border border-blue-200">
                                                {role}
                                            </span>
                                        </div>
                                        <button
                                            type="button"
                                            onClick={() => setIsPasswordModalOpen(true)}
                                            title="내 비밀번호 변경"
                                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 transition-colors"
                                        >
                                            <KeyRound className="w-3.5 h-3.5 text-blue-600" />
                                            <span className="hidden sm:inline">비밀번호 변경</span>
                                        </button>
                                        <HeaderManualToggleButton role={role} />
                                        <button
                                            onClick={() => signOut({ callbackUrl: "/login" })}
                                            className="p-2 text-slate-400 hover:text-red-600 transition-colors rounded-full hover:bg-slate-100"
                                            title="로그아웃"
                                        >
                                            <LogOut className="h-5 w-5" />
                                        </button>
                                    </>
                                ) : (
                                    <Link
                                        href="/login"
                                        className="inline-flex items-center px-4 py-2 border border-transparent text-sm font-medium rounded-md shadow-sm text-white bg-blue-600 hover:bg-blue-700 transition-colors"
                                    >
                                        로그인
                                    </Link>
                                )}
                            </div>
                        </header>

                        {/* Main Body */}
                        <main className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8 print:p-0 print:overflow-visible print:block print:h-auto">
                            {children}
                        </main>
                    </div>
                </div>

                {/* 전역 도움말 팝업 · 우측 슬라이드 설명서 · 대표원장 편집 모달 · 본인 비밀번호 변경 모달 */}
                <ManualHelpPopupModal />
                <InstructorManualDrawer />
                <InstructorManualEditorModal />
                <ChangePasswordModal
                    isOpen={isPasswordModalOpen}
                    onClose={() => setIsPasswordModalOpen(false)}
                    userName={session?.user?.name}
                    userEmail={session?.user?.email}
                    userRole={role}
                />
            </InstructorManualProvider>
        </MenuPermissionProvider>
    );
}
