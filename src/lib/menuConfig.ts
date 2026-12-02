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

export interface MenuConfigItem {
    key: MenuKey;
    label: string;
    description: string;
    visible: boolean;
    roles: StaffRole[];
    lockOwner?: boolean; // 대표원장 본인이 설정 메뉴에 접근 불능이 되지 않도록 보호
}

export const SIDEBAR_CONFIG_SETTING_KEY = 'SIDEBAR_MENU_CONFIG';

export const DEFAULT_MENU_ITEMS: MenuConfigItem[] = [
    {
        key: 'dashboard',
        label: '대시보드',
        description: '역할별 메인 요약 대시보드 화면',
        visible: true,
        roles: ['OWNER', 'ADMIN', 'INSTRUCTOR']
    },
    {
        key: 'courses',
        label: '온라인 과정 관리',
        description: '온라인 단과 강좌 및 강의 차시 관리',
        visible: true,
        roles: ['OWNER', 'ADMIN', 'INSTRUCTOR']
    },
    {
        key: 'users',
        label: '사용자 관리',
        description: '시스템 접속 계정(원장·관리자·강사) 관리',
        visible: true,
        roles: ['OWNER']
    },
    {
        key: 'notices',
        label: '공지사항',
        description: '학원 공지사항 및 포스터 등록·조회',
        visible: true,
        roles: ['OWNER', 'ADMIN', 'INSTRUCTOR']
    },
    {
        key: 'students',
        label: '학생 관리',
        description: '수강생·학부모·수강 과목 및 QR 관리',
        visible: true,
        roles: ['OWNER', 'ADMIN', 'INSTRUCTOR']
    },
    {
        key: 'attendance',
        label: '출결 대시보드',
        description: '수강생 출결 기록 및 잔여 회차 조회·등록',
        visible: true,
        roles: ['OWNER', 'ADMIN', 'INSTRUCTOR']
    },
    {
        key: 'billing',
        label: '수강료 관리',
        description: '신한은행 입금 대사, 청구·납부·미납 및 출결 회차 확인',
        visible: true,
        roles: ['OWNER', 'ADMIN']
    },
    {
        key: 'instructors',
        label: '강사 관리',
        description: '소속 강사 배분율, 공제액, 계좌 및 담당 학생 현황',
        visible: true,
        roles: ['OWNER']
    },
    {
        key: 'owner_payroll',
        label: '전체 급여 정산',
        description: '전체 강사 월별 수업료·환율·실지급 급여 정산',
        visible: true,
        roles: ['OWNER']
    },
    {
        key: 'instructor_payroll',
        label: '급여 명세서',
        description: '개별 강사 본인 월별 급여 명세서 조회',
        visible: true,
        roles: ['INSTRUCTOR']
    },
    {
        key: 'scanner',
        label: 'QR 출석 스캐너',
        description: '카메라 QR 스캔 및 번호 검색 출석 체크',
        visible: true,
        roles: ['OWNER', 'ADMIN', 'INSTRUCTOR']
    },
    {
        key: 'shuttles',
        label: '차량 시간표',
        description: '호차별·요일별 셔틀버스 운행 시간표',
        visible: true,
        roles: ['OWNER', 'ADMIN', 'INSTRUCTOR']
    },
    {
        key: 'settings',
        label: '시스템 설정',
        description: '로고, 학원 정보, 메뉴 노출·권한 설정 및 데이터 백업',
        visible: true,
        roles: ['OWNER'],
        lockOwner: true
    }
];

export function parseSidebarMenuConfig(rawJson?: string | null): MenuConfigItem[] {
    if (!rawJson) {
        return DEFAULT_MENU_ITEMS.map((item) => ({ ...item, roles: [...item.roles] }));
    }

    try {
        const parsed = JSON.parse(rawJson);
        if (!Array.isArray(parsed)) {
            return DEFAULT_MENU_ITEMS.map((item) => ({ ...item, roles: [...item.roles] }));
        }

        const byKey = new Map<string, { visible?: boolean; roles?: string[] }>();
        for (const entry of parsed) {
            if (entry && typeof entry.key === 'string') {
                byKey.set(entry.key, entry);
            }
        }

        return DEFAULT_MENU_ITEMS.map((def) => {
            const saved = byKey.get(def.key);
            if (!saved) {
                return { ...def, roles: [...def.roles] };
            }

            let visible = typeof saved.visible === 'boolean' ? saved.visible : def.visible;
            let roles: StaffRole[] = Array.isArray(saved.roles)
                ? (saved.roles.filter((r): r is StaffRole =>
                      r === 'OWNER' || r === 'ADMIN' || r === 'INSTRUCTOR'
                  ))
                : [...def.roles];

            if (def.lockOwner) {
                visible = true;
                if (!roles.includes('OWNER')) {
                    roles = ['OWNER', ...roles];
                }
            }

            return {
                ...def,
                visible,
                roles
            };
        });
    } catch {
        return DEFAULT_MENU_ITEMS.map((item) => ({ ...item, roles: [...item.roles] }));
    }
}

export function serializeSidebarMenuConfig(items: MenuConfigItem[]): string {
    return JSON.stringify(
        items.map((item) => ({
            key: item.key,
            visible: item.lockOwner ? true : item.visible,
            roles: item.lockOwner
                ? Array.from(new Set<StaffRole>(['OWNER', ...item.roles]))
                : item.roles
        }))
    );
}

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
