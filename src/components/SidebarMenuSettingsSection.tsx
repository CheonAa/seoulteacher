'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import {
    SlidersHorizontal,
    Save,
    RotateCcw,
    Eye,
    EyeOff,
    ShieldCheck,
    LayoutDashboard,
    Pencil
} from 'lucide-react';
import {
    MenuConfigItem,
    MenuKey,
    SIDEBAR_CONFIG_SETTING_KEY,
    StaffRole,
    cloneDefaultMenuItems,
    parseSidebarMenuConfig,
    serializeSidebarMenuConfig
} from '@/lib/menuConfig';

const ROLE_LABELS: {
    role: StaffRole;
    label: string;
    headerClass: string;
    viewCheckedClass: string;
    editCheckedClass: string;
}[] = [
    {
        role: 'OWNER',
        label: '대표원장',
        headerClass: 'text-purple-800 bg-purple-50/60',
        viewCheckedClass: 'bg-purple-50 border-purple-300 text-purple-900',
        editCheckedClass: 'bg-amber-50 border-amber-300 text-amber-900'
    },
    {
        role: 'ADMIN',
        label: '관리자',
        headerClass: 'text-blue-800 bg-blue-50/60',
        viewCheckedClass: 'bg-blue-50 border-blue-300 text-blue-900',
        editCheckedClass: 'bg-amber-50 border-amber-300 text-amber-900'
    },
    {
        role: 'INSTRUCTOR',
        label: '강사',
        headerClass: 'text-emerald-800 bg-emerald-50/60',
        viewCheckedClass: 'bg-emerald-50 border-emerald-300 text-emerald-900',
        editCheckedClass: 'bg-amber-50 border-amber-300 text-amber-900'
    }
];

const DASHBOARD_WIDGET_LABELS: Partial<Record<MenuKey, string>> = {
    students: '학생 수 요약 카드 · 수강생 잔여회차 보드',
    attendance: '출결 요약 카드 · 오늘/최근 출결 현황',
    billing: '미납 청구·회차 초과 요약 카드',
    instructors: '활동 강사 현황 카드',
    owner_payroll: '당월 전체 발생 수업료 · 급여정산 카드',
    instructor_payroll: '예상 실수령액 카드 · 급여 차트/명세서',
    users: '시스템 등록 계정 요약 카드',
    courses: '온라인 개설 강좌 요약 카드',
    notices: '최근 공지사항 보드',
    scanner: 'QR 출석 스캐너 바로가기 카드',
    shuttles: '차량 운행 시간표 보드',
    settings: '메뉴·시스템 설정 바로가기 버튼'
};

export default function SidebarMenuSettingsSection() {
    const router = useRouter();
    const [menuItems, setMenuItems] = useState<MenuConfigItem[]>(cloneDefaultMenuItems);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [previewRole, setPreviewRole] = useState<StaffRole>('ADMIN');
    const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

    useEffect(() => {
        const load = async () => {
            try {
                const res = await fetch('/api/settings', { cache: 'no-store' });
                if (res.ok) {
                    const data = await res.json();
                    setMenuItems(parseSidebarMenuConfig(data[SIDEBAR_CONFIG_SETTING_KEY]));
                }
            } catch (err) {
                console.error('Failed to load sidebar menu config', err);
            } finally {
                setLoading(false);
            }
        };
        load();
    }, []);

    const toggleVisible = (index: number) => {
        setMenuItems((prev) => {
            const next = [...prev];
            const item = {
                ...next[index],
                roles: [...next[index].roles],
                editRoles: [...next[index].editRoles]
            };
            if (item.lockOwner) return prev;
            item.visible = !item.visible;
            next[index] = item;
            return next;
        });
    };

    const toggleViewRole = (index: number, role: StaffRole) => {
        setMenuItems((prev) => {
            const next = [...prev];
            const item = {
                ...next[index],
                roles: [...next[index].roles],
                editRoles: [...next[index].editRoles]
            };
            if (item.lockOwner && role === 'OWNER') return prev;

            if (item.roles.includes(role)) {
                item.roles = item.roles.filter((r) => r !== role);
                // 보기 권한 해제 시 편집 권한도 자동 해제
                item.editRoles = item.editRoles.filter((r) => r !== role);
            } else {
                item.roles.push(role);
            }
            next[index] = item;
            return next;
        });
    };

    const toggleEditRole = (index: number, role: StaffRole) => {
        setMenuItems((prev) => {
            const next = [...prev];
            const item = {
                ...next[index],
                roles: [...next[index].roles],
                editRoles: [...next[index].editRoles]
            };
            if (item.noEditMode) return prev;
            if (item.lockOwner && role === 'OWNER') return prev;

            if (item.editRoles.includes(role)) {
                item.editRoles = item.editRoles.filter((r) => r !== role);
            } else {
                item.editRoles.push(role);
                // 수정·편집 권한 체크 시 보기 권한도 자동 활성화
                if (!item.roles.includes(role)) {
                    item.roles.push(role);
                }
            }
            next[index] = item;
            return next;
        });
    };

    const handleResetDefaults = () => {
        if (
            !confirm(
                '역할별 보기·편집 권한 및 좌측 메뉴·대시보드 노출 설정을 초기 기본값으로 되돌리시겠습니까?'
            )
        ) {
            return;
        }
        setMenuItems(cloneDefaultMenuItems());
        setNotice(null);
    };

    const handleSave = async () => {
        setSaving(true);
        setNotice(null);
        try {
            const serialized = serializeSidebarMenuConfig(menuItems);
            const res = await fetch('/api/settings', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    [SIDEBAR_CONFIG_SETTING_KEY]: serialized
                })
            });

            if (!res.ok) throw new Error('저장에 실패했습니다.');

            window.dispatchEvent(new Event('sidebar-config-updated'));
            router.refresh();
            setNotice({
                type: 'success',
                text: '역할별(대표원장·관리자·강사) 보기 권한 및 수정·편집 권한 설정이 좌측 메뉴, 대시보드, 각 관리 화면에 즉시 반영되었습니다.'
            });
        } catch (err: any) {
            setNotice({
                type: 'error',
                text: err.message || '권한 설정 저장 중 오류가 발생했습니다.'
            });
        } finally {
            setSaving(false);
        }
    };

    const previewMenus = menuItems.filter(
        (m) => m.visible && m.roles.includes(previewRole)
    );
    const isDashboardEnabledForPreview = previewMenus.some((m) => m.key === 'dashboard');
    const previewDashboardWidgets = previewMenus.filter(
        (m) => m.key !== 'dashboard' && DASHBOARD_WIDGET_LABELS[m.key]
    );

    return (
        <div
            id="menu-config"
            className="bg-white shadow rounded-lg border border-blue-200 overflow-hidden scroll-mt-6"
        >
            <div className="px-4 py-5 sm:px-6 border-b border-slate-200 bg-blue-50/50 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div>
                    <h3 className="text-lg leading-6 font-bold text-slate-900 flex items-center gap-2">
                        <SlidersHorizontal className="w-5 h-5 text-blue-600" />
                        역할별 메뉴 · 대시보드 노출 및 보기 / 수정·편집 권한 설정 (대표원장 전용)
                    </h3>
                    <p className="mt-1 text-xs sm:text-sm text-slate-600">
                        각 기능별로 <strong>대표원장 · 관리자 · 강사</strong>의{' '}
                        <span className="inline-flex items-center gap-0.5 font-semibold text-blue-700">
                            [보기]
                        </span>{' '}
                        권한(좌측 메뉴·대시보드 노출 및 열람)과{' '}
                        <span className="inline-flex items-center gap-0.5 font-semibold text-amber-700">
                            [편집]
                        </span>{' '}
                        권한(등록·수정·삭제·저장)을 각각 나누어 설정할 수 있습니다.
                    </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                    <button
                        type="button"
                        onClick={handleResetDefaults}
                        className="inline-flex items-center px-3 py-2 border border-slate-300 text-xs sm:text-sm font-medium rounded-md text-slate-700 bg-white hover:bg-slate-50 gap-1.5"
                    >
                        <RotateCcw className="w-4 h-4 text-slate-500" />
                        기본값 복원
                    </button>
                    <button
                        type="button"
                        disabled={saving || loading}
                        onClick={handleSave}
                        className="inline-flex items-center px-4 py-2 border border-transparent text-xs sm:text-sm font-semibold rounded-md text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 shadow-sm gap-1.5"
                    >
                        <Save className="w-4 h-4" />
                        {saving ? '저장 중...' : '권한 · 메뉴 설정 저장'}
                    </button>
                </div>
            </div>

            {notice && (
                <div
                    className={`mx-4 sm:mx-6 mt-4 p-3 rounded-md text-sm font-medium border ${
                        notice.type === 'success'
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                            : 'bg-red-50 text-red-800 border-red-200'
                    }`}
                >
                    {notice.text}
                </div>
            )}

            {/* 권한 안내 범례 */}
            <div className="mx-4 sm:mx-6 mt-4 px-3.5 py-2.5 rounded-lg bg-slate-50 border border-slate-200 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-slate-600">
                <span className="font-bold text-slate-800">권한 구분 안내:</span>
                <span className="inline-flex items-center gap-1">
                    <Eye className="w-3.5 h-3.5 text-blue-600" />
                    <strong>보기</strong>만 체크 = 좌측 메뉴·대시보드 표시 및 <strong>열람(조회·엑셀/PDF 다운로드)만 가능</strong>
                </span>
                <span className="inline-flex items-center gap-1">
                    <Pencil className="w-3.5 h-3.5 text-amber-600" />
                    <strong>편집</strong>까지 체크 = 보기 + <strong>신규 등록·수정·삭제·저장 가능</strong> (편집 체크 시 보기 자동 포함)
                </span>
            </div>

            <div className="p-4 sm:p-6 grid grid-cols-1 xl:grid-cols-12 gap-6">
                {/* Left Table: Split View/Edit Checkboxes */}
                <div className="xl:col-span-8 overflow-x-auto border border-slate-200 rounded-lg">
                    <table className="min-w-full divide-y divide-slate-200">
                        <thead className="bg-slate-50">
                            <tr>
                                <th className="px-3 py-3 text-center text-xs font-semibold text-slate-600 whitespace-nowrap w-20">
                                    전체 표시
                                </th>
                                <th className="px-3 py-3 text-left text-xs font-semibold text-slate-600 min-w-[200px]">
                                    메뉴 · 대시보드 기능 항목
                                </th>
                                {ROLE_LABELS.map(({ role, label, headerClass }) => (
                                    <th
                                        key={role}
                                        className={`px-3 py-2.5 text-center text-xs font-bold whitespace-nowrap border-l border-slate-200 ${headerClass}`}
                                    >
                                        <div>{label}</div>
                                        <div className="text-[10px] font-medium opacity-75 mt-0.5">
                                            보기 / 수정·편집
                                        </div>
                                    </th>
                                ))}
                            </tr>
                        </thead>
                        <tbody className="bg-white divide-y divide-slate-200">
                            {menuItems.map((item, idx) => (
                                <tr
                                    key={item.key}
                                    className={`transition-colors ${
                                        !item.visible ? 'bg-slate-50/80 opacity-60' : 'hover:bg-slate-50/40'
                                    }`}
                                >
                                    <td className="px-3 py-3 text-center whitespace-nowrap">
                                        <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                                            <input
                                                type="checkbox"
                                                checked={item.visible}
                                                disabled={item.lockOwner}
                                                onChange={() => toggleVisible(idx)}
                                                className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer disabled:opacity-50"
                                            />
                                            {item.visible ? (
                                                <span className="inline-flex items-center gap-0.5 text-xs font-semibold text-blue-700">
                                                    <Eye className="w-3.5 h-3.5" /> 표시
                                                </span>
                                            ) : (
                                                <span className="inline-flex items-center gap-0.5 text-xs font-medium text-slate-500">
                                                    <EyeOff className="w-3.5 h-3.5" /> 숨김
                                                </span>
                                            )}
                                        </label>
                                    </td>

                                    <td className="px-3 py-3">
                                        <div className="text-sm font-semibold text-slate-900 flex flex-wrap items-center gap-1.5">
                                            {item.label}
                                            {item.lockOwner && (
                                                <span className="text-[11px] font-medium px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200">
                                                    원장 필수 고정
                                                </span>
                                            )}
                                            {item.noEditMode && (
                                                <span className="text-[11px] font-medium px-1.5 py-0.5 rounded bg-slate-100 text-slate-500 border border-slate-200">
                                                    요약·조회 화면
                                                </span>
                                            )}
                                        </div>
                                        <div className="text-xs text-slate-500 mt-0.5">
                                            {DASHBOARD_WIDGET_LABELS[item.key]
                                                ? `대시보드 연동: ${DASHBOARD_WIDGET_LABELS[item.key]}`
                                                : item.description}
                                        </div>
                                    </td>

                                    {ROLE_LABELS.map(
                                        ({ role, viewCheckedClass, editCheckedClass }) => {
                                            const canView = item.roles.includes(role);
                                            const canEdit =
                                                !item.noEditMode &&
                                                canView &&
                                                item.editRoles.includes(role);
                                            const locked = Boolean(
                                                item.lockOwner && role === 'OWNER'
                                            );

                                            return (
                                                <td
                                                    key={role}
                                                    className="px-2.5 py-2.5 text-center whitespace-nowrap border-l border-slate-100"
                                                >
                                                    <div className="inline-flex items-center justify-center gap-1.5">
                                                        {/* 보기 체크박스 */}
                                                        <label
                                                            title="보기 권한: 좌측 메뉴·대시보드 표시 및 페이지 열람 허용"
                                                            className={`inline-flex items-center gap-1 px-2 py-1 rounded border text-xs font-semibold transition-colors select-none ${
                                                                !item.visible || locked
                                                                    ? 'cursor-not-allowed opacity-60'
                                                                    : 'cursor-pointer'
                                                            } ${
                                                                canView
                                                                    ? viewCheckedClass
                                                                    : 'bg-white border-slate-200 text-slate-400 hover:border-slate-300'
                                                            }`}
                                                        >
                                                            <input
                                                                type="checkbox"
                                                                checked={canView}
                                                                disabled={!item.visible || locked}
                                                                onChange={() =>
                                                                    toggleViewRole(idx, role)
                                                                }
                                                                className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600 focus:ring-blue-500 disabled:opacity-50"
                                                            />
                                                            <span>보기</span>
                                                        </label>

                                                        {/* 수정·편집 체크박스 */}
                                                        {item.noEditMode ? (
                                                            <span
                                                                className="inline-flex items-center px-2 py-1 rounded border border-dashed border-slate-200 text-[11px] text-slate-400 select-none"
                                                                title="별도의 등록/편집 동작이 없는 조회·요약 전용 메뉴입니다."
                                                            >
                                                                조회전용
                                                            </span>
                                                        ) : (
                                                            <label
                                                                title="수정·편집 권한: 등록, 수정, 삭제, 저장, 업로드 허용 (체크 시 보기 권한 자동 포함)"
                                                                className={`inline-flex items-center gap-1 px-2 py-1 rounded border text-xs font-semibold transition-colors select-none ${
                                                                    !item.visible || locked
                                                                        ? 'cursor-not-allowed opacity-60'
                                                                        : 'cursor-pointer'
                                                                } ${
                                                                    canEdit
                                                                        ? editCheckedClass
                                                                        : 'bg-white border-slate-200 text-slate-400 hover:border-slate-300'
                                                                }`}
                                                            >
                                                                <input
                                                                    type="checkbox"
                                                                    checked={canEdit}
                                                                    disabled={
                                                                        !item.visible || locked
                                                                    }
                                                                    onChange={() =>
                                                                        toggleEditRole(idx, role)
                                                                    }
                                                                    className="h-3.5 w-3.5 rounded border-slate-300 text-amber-600 focus:ring-amber-500 disabled:opacity-50"
                                                                />
                                                                <span>편집</span>
                                                            </label>
                                                        )}
                                                    </div>
                                                </td>
                                            );
                                        }
                                    )}
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>

                {/* Right Column: Live Role Sidebar & Dashboard & Permission Preview */}
                <div className="xl:col-span-4 flex flex-col">
                    <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 flex-1 space-y-4">
                        <div>
                            <div className="flex items-center gap-1.5 text-xs font-bold text-slate-700 mb-2.5">
                                <ShieldCheck className="w-4 h-4 text-blue-600" />
                                역할별 좌측 메뉴 · 대시보드 · 권한 미리보기
                            </div>

                            <div className="grid grid-cols-3 gap-1 bg-slate-200/70 p-1 rounded-md">
                                {ROLE_LABELS.map(({ role, label }) => (
                                    <button
                                        key={role}
                                        type="button"
                                        onClick={() => setPreviewRole(role)}
                                        className={`py-1.5 text-xs font-semibold rounded transition-colors ${
                                            previewRole === role
                                                ? 'bg-white text-blue-700 shadow-sm'
                                                : 'text-slate-600 hover:text-slate-900'
                                        }`}
                                    >
                                        {label}
                                    </button>
                                ))}
                            </div>
                        </div>

                        {/* 좌측 메뉴 및 보기/편집 배지 미리보기 */}
                        <div className="bg-blue-900 text-white rounded-lg p-3 space-y-1.5 shadow-inner">
                            <div className="text-[11px] font-semibold text-blue-300 px-2 pb-1.5 border-b border-blue-800 mb-1.5 flex items-center justify-between">
                                <span>
                                    {ROLE_LABELS.find((r) => r.role === previewRole)?.label} 좌측 메뉴 ({previewMenus.length}개)
                                </span>
                                <span className="text-[10px] text-blue-200">권한 상태</span>
                            </div>
                            {previewMenus.length === 0 ? (
                                <div className="text-xs text-blue-200/70 py-4 text-center">
                                    표시될 좌측 메뉴가 없습니다.
                                </div>
                            ) : (
                                previewMenus.map((m) => {
                                    const editable =
                                        !m.noEditMode && m.editRoles.includes(previewRole);
                                    return (
                                        <div
                                            key={m.key}
                                            className="px-2.5 py-1.5 rounded text-xs font-medium bg-blue-800/60 text-blue-50 flex items-center justify-between gap-2"
                                        >
                                            <div className="flex items-center gap-2 truncate">
                                                <span className="w-1.5 h-1.5 rounded-full bg-blue-300 shrink-0" />
                                                <span className="truncate">{m.label}</span>
                                            </div>
                                            {m.noEditMode ? (
                                                <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-blue-950/70 text-blue-200 border border-blue-700 shrink-0">
                                                    보기(요약)
                                                </span>
                                            ) : editable ? (
                                                <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-400/20 text-amber-200 border border-amber-400/40 shrink-0">
                                                    보기+편집
                                                </span>
                                            ) : (
                                                <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-slate-900/50 text-sky-200 border border-sky-400/30 shrink-0">
                                                    보기 전용
                                                </span>
                                            )}
                                        </div>
                                    );
                                })
                            )}
                        </div>

                        {/* 대시보드 노출 위젯 미리보기 */}
                        <div className="bg-white border border-slate-200 rounded-lg p-3 space-y-1.5">
                            <div className="text-[11px] font-bold text-slate-700 pb-1.5 border-b border-slate-100 flex items-center gap-1.5">
                                <LayoutDashboard className="w-3.5 h-3.5 text-indigo-600" />
                                {ROLE_LABELS.find((r) => r.role === previewRole)?.label} 대시보드 노출 위젯
                            </div>
                            {!isDashboardEnabledForPreview ? (
                                <div className="text-xs text-slate-400 py-4 text-center">
                                    대시보드 보기 항목이 해제되어 위젯 대신 바로가기 안내만 표시됩니다.
                                </div>
                            ) : previewDashboardWidgets.length === 0 ? (
                                <div className="text-xs text-slate-400 py-4 text-center">
                                    보기 체크된 기능 위젯이 없습니다.
                                </div>
                            ) : (
                                previewDashboardWidgets.map((m) => (
                                    <div
                                        key={`dash-${m.key}`}
                                        className="px-2.5 py-1.5 rounded bg-indigo-50/50 border border-indigo-100 text-[11px] text-slate-700 flex items-start gap-1.5"
                                    >
                                        <span className="font-bold text-indigo-700 shrink-0">
                                            [{m.label}]
                                        </span>
                                        <span className="text-slate-600">
                                            {DASHBOARD_WIDGET_LABELS[m.key]}
                                        </span>
                                    </div>
                                ))
                            )}
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
}
