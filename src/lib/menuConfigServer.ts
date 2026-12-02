import { prisma } from '@/lib/prisma';
import {
    MenuKey,
    SIDEBAR_CONFIG_SETTING_KEY,
    isMenuAllowedForRole,
    parseSidebarMenuConfig
} from './menuConfig';

export async function checkServerMenuAccess(
    key: MenuKey,
    role?: string | null
): Promise<boolean> {
    if (!role) return false;
    if (role === 'OWNER' && key === 'settings') return true;

    const row = await prisma.systemSettings.findUnique({
        where: { key: SIDEBAR_CONFIG_SETTING_KEY }
    });
    const config = parseSidebarMenuConfig(row?.value);
    return isMenuAllowedForRole(config, key, role);
}
