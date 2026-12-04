export type StaffRole = 'OWNER' | 'ADMIN' | 'INSTRUCTOR';

export type MenuKey =
    | 'dashboard'
    | 'courses'
    | 'users'
    | 'notices'
    | 'students'
    | 'attendance'
    | 'billing'
    | 'instructors'
    | 'owner_payroll'
    | 'instructor_payroll'
    | 'scanner'
    | 'shuttles'
    | 'settings';

export type MenuPermissionLevel = 'edit' | 'view' | 'none';

export interface MenuConfigItem {
    key: MenuKey;
    label: string;
    description: string;
    visible: boolean;
    /** 보기(열람 · 좌측 메뉴 · 대시보드 노출) 허용 역할 */
    roles: StaffRole[];
    /** 수정·편집(등록 · 수정 · 삭제 · 저장 · 업로드) 허용 역할 (항상 roles의 부분집합) */
    editRoles: StaffRole[];
    /** 대표원장 본인이 설정 메뉴에 접근·편집 불능이 되지 않도록 보호 */
    lockOwner?: boolean;
    /** 별도의 등록/수정 기능이 없는 조회·요약 전용 화면 여부 */
    noEditMode?: boolean;
}

export const SIDEBAR_CONFIG_SETTING_KEY = 'SIDEBAR_MENU_CONFIG';

const VALID_ROLES: StaffRole[] = ['OWNER', 'ADMIN', 'INSTRUCTOR'];

function sanitizeRoles(input: unknown, fallback: StaffRole[]): StaffRole[] {
    if (!Array.isArray(input)) return [...fallback];
    const filtered = input.filter((r): r is StaffRole =>
        VALID_ROLES.includes(r as StaffRole)
    );
    return Array.from(new Set(filtered));
}

export const DEFAULT_MENU_ITEMS: MenuConfigItem[] = [
    {
        key: 'dashboard',
        label: '대시보드',
        description: '역할별 메인 요약 대시보드 화면',
        visible: true,
        roles: ['OWNER', 'ADMIN', 'INSTRUCTOR'],
        editRoles: [],
        noEditMode: true
    },
    {
        key: 'courses',
        label: '온라인 과정 관리',
        description: '온라인 단과 강좌 개설 · 커리큘럼 편집 · 수강생 관리',
        visible: true,
        roles: ['OWNER', 'ADMIN', 'INSTRUCTOR'],
        editRoles: ['OWNER', 'ADMIN', 'INSTRUCTOR']
    },
    {
        key: 'users',
        label: '사용자 관리',
        description: '시스템 접속 계정(원장·관리자·강사) 생성·수정·삭제',
        visible: true,
        roles: ['OWNER'],
        editRoles: ['OWNER']
    },
    {
        key: 'notices',
        label: '공지사항',
        description: '학원 공지사항 및 포스터 조회 · 작성 · 수정 · 삭제',
        visible: true,
        roles: ['OWNER', 'ADMIN', 'INSTRUCTOR'],
        editRoles: ['OWNER', 'ADMIN']
    },
    {
        key: 'students',
        label: '학생 관리',
        description: '수강생·학부모·수강 과목 조회 및 등록·수정·삭제·상담 기록',
        visible: true,
        roles: ['OWNER', 'ADMIN', 'INSTRUCTOR'],
        editRoles: ['OWNER', 'ADMIN', 'INSTRUCTOR']
    },
    {
        key: 'attendance',
        label: '출결 대시보드',
        description: '일별 출결 현황·잔여 회차 조회 및 날짜 클릭 출결 체크',
        visible: true,
        roles: ['OWNER', 'ADMIN', 'INSTRUCTOR'],
        editRoles: ['OWNER', 'ADMIN', 'INSTRUCTOR']
    },
    {
        key: 'billing',
        label: '수강료 관리',
        description: '신한은행 입금 대사, 청구·납부·미납 및 출결 회차 확인·편집',
        visible: true,
        roles: ['OWNER', 'ADMIN'],
        editRoles: ['OWNER', 'ADMIN']
    },
    {
        key: 'instructors',
        label: '강사 관리',
        description: '소속 강사 배분율, 공제액, 계좌 조회 및 등록·수정·삭제',
        visible: true,
        roles: ['OWNER'],
        editRoles: ['OWNER']
    },
    {
        key: 'owner_payroll',
        label: '전체 급여 정산',
        description: '전체 강사 월별 수업료·환율 조회 및 급여 정산 입력·저장',
        visible: true,
        roles: ['OWNER'],
        editRoles: ['OWNER']
    },
    {
        key: 'instructor_payroll',
        label: '급여 명세서',
        description: '개별 강사 본인 월별 급여 명세서 조회',
        visible: true,
        roles: ['INSTRUCTOR'],
        editRoles: [],
        noEditMode: true
    },
    {
        key: 'scanner',
        label: 'QR 출석 스캐너',
        description: '카메라 QR 스캔 및 번호 검색 출석 체크 실행',
        visible: true,
        roles: ['OWNER', 'ADMIN', 'INSTRUCTOR'],
        editRoles: ['OWNER', 'ADMIN', 'INSTRUCTOR']
    },
    {
        key: 'shuttles',
        label: '차량 시간표',
        description: '호차별·요일별 셔틀버스 시간표 조회 및 노선·시간표 편집',
        visible: true,
        roles: ['OWNER', 'ADMIN', 'INSTRUCTOR'],
        editRoles: ['OWNER', 'ADMIN']
    },
    {
        key: 'settings',
        label: '시스템 설정',
        description: '로고, 학원 정보, 역할별 보기·편집 권한 설정 및 데이터 백업',
        visible: true,
        roles: ['OWNER'],
        editRoles: ['OWNER'],
        lockOwner: true
    }
];

export function cloneDefaultMenuItems(): MenuConfigItem[] {
    return DEFAULT_MENU_ITEMS.map((item) => ({
        ...item,
        roles: [...item.roles],
        editRoles: [...item.editRoles]
    }));
}

export function parseSidebarMenuConfig(rawJson?: string | null): MenuConfigItem[] {
    if (!rawJson) {
        return cloneDefaultMenuItems();
    }

    try {
        const parsed = JSON.parse(rawJson);
        if (!Array.isArray(parsed)) {
            return cloneDefaultMenuItems();
        }

        const byKey = new Map<
            string,
            { visible?: boolean; roles?: unknown; editRoles?: unknown }
        >();
        for (const entry of parsed) {
            if (entry && typeof entry.key === 'string') {
                byKey.set(entry.key, entry);
            }
        }

        return DEFAULT_MENU_ITEMS.map((def) => {
            const saved = byKey.get(def.key);
            if (!saved) {
                return {
                    ...def,
                    roles: [...def.roles],
                    editRoles: [...def.editRoles]
                };
            }

            let visible = typeof saved.visible === 'boolean' ? saved.visible : def.visible;
            let roles = sanitizeRoles(saved.roles, def.roles);

            // 기존 저장 포맷(editRoles 미포함) 호환: 기본 editRoles 중 현재 보기 권한(roles)에 포함된 역할 유지
            let editRoles: StaffRole[];
            if (def.noEditMode) {
                editRoles = [];
            } else if (Array.isArray(saved.editRoles)) {
                editRoles = sanitizeRoles(saved.editRoles, def.editRoles).filter((r) =>
                    roles.includes(r)
                );
            } else {
                editRoles = def.editRoles.filter((r) => roles.includes(r));
            }

            if (def.lockOwner) {
                visible = true;
                if (!roles.includes('OWNER')) {
                    roles = ['OWNER', ...roles];
                }
                if (!def.noEditMode && !editRoles.includes('OWNER')) {
                    editRoles = ['OWNER', ...editRoles];
                }
            }

            return {
                ...def,
                visible,
                roles,
                editRoles
            };
        });
    } catch {
        return cloneDefaultMenuItems();
    }
}

export function serializeSidebarMenuConfig(items: MenuConfigItem[]): string {
    return JSON.stringify(
        items.map((item) => {
            const roles: StaffRole[] = item.lockOwner
                ? Array.from(new Set<StaffRole>(['OWNER', ...item.roles]))
                : Array.from(new Set<StaffRole>(item.roles));

            let editRoles: StaffRole[] = item.noEditMode
                ? []
                : Array.from(new Set<StaffRole>(item.editRoles)).filter((r) =>
                      roles.includes(r)
                  );

            if (item.lockOwner && !item.noEditMode && !editRoles.includes('OWNER')) {
                editRoles = ['OWNER', ...editRoles];
            }

            return {
                key: item.key,
                visible: item.lockOwner ? true : item.visible,
                roles,
                editRoles
            };
        })
    );
}

/** 보기(열람 · 메뉴 노출 · 대시보드 위젯 노출) 권한 확인 */
export function isMenuAllowedForRole(
    items: MenuConfigItem[],
    key: MenuKey,
    role: string
): boolean {
    if (key === 'settings' && role === 'OWNER') return true;
    const found = items.find((i) => i.key === key);
    if (!found) return false;
    if (!found.visible) return false;
    return found.roles.includes(role as StaffRole);
}

/** 수정·편집(등록 · 수정 · 삭제 · 저장 · 업로드) 권한 확인 */
export function isMenuEditableForRole(
    items: MenuConfigItem[],
    key: MenuKey,
    role: string
): boolean {
    if (key === 'settings' && role === 'OWNER') return true;
    const found = items.find((i) => i.key === key);
    if (!found) return false;
    if (!found.visible) return false;
    if (found.noEditMode) return false;
    const staffRole = role as StaffRole;
    return found.roles.includes(staffRole) && found.editRoles.includes(staffRole);
}

export function getRoleMenuPermission(
    items: MenuConfigItem[],
    key: MenuKey,
    role: string
): MenuPermissionLevel {
    if (!isMenuAllowedForRole(items, key, role)) return 'none';
    const found = items.find((i) => i.key === key);
    if (found?.noEditMode) return 'view';
    return isMenuEditableForRole(items, key, role) ? 'edit' : 'view';
}
