import { prisma } from '@/lib/prisma';
import {
    MenuConfigItem,
    MenuKey,
    SIDEBAR_CONFIG_SETTING_KEY,
    isMenuAllowedForRole,
    parseSidebarMenuConfig
} from './menuConfig';

export async function getServerMenuConfig(): Promise<MenuConfigItem[]> {
    const row = await prisma.systemSettings.findUnique({
        where: { key: SIDEBAR_CONFIG_SETTING_KEY }
    });
    return parseSidebarMenuConfig(row?.value);
}

export async function getAllowedMenuSetForRole(role?: string | null): Promise<Set<MenuKey>> {
    const allowed = new Set<MenuKey>();
    if (!role) return allowed;

    const config = await getServerMenuConfig();
    for (const item of config) {
        if (isMenuAllowedForRole(config, item.key, role)) {
            allowed.add(item.key);
        }
    }
    return allowed;
}

export async function checkServerMenuAccess(
    key: MenuKey,
    role?: string | null
): Promise<boolean> {
    if (!role) return false;
    if (role === 'OWNER' && key === 'settings') return true;

    const config = await getServerMenuConfig();
    return isMenuAllowedForRole(config, key, role);
}
