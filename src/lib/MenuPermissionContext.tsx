'use client';

import { createContext, useContext, useMemo } from 'react';
import {
    MenuConfigItem,
    MenuKey,
    MenuPermissionLevel,
    cloneDefaultMenuItems,
    getRoleMenuPermission,
    isMenuAllowedForRole,
    isMenuEditableForRole
} from './menuConfig';

interface MenuPermissionContextValue {
    menuConfig: MenuConfigItem[];
    role: string;
    loaded: boolean;
    canView: (key: MenuKey) => boolean;
    canEdit: (key: MenuKey) => boolean;
    getPermission: (key: MenuKey) => MenuPermissionLevel;
}

const defaultItems = cloneDefaultMenuItems();

const MenuPermissionContext = createContext<MenuPermissionContextValue>({
    menuConfig: defaultItems,
    role: 'GUEST',
    loaded: false,
    canView: () => false,
    canEdit: () => false,
    getPermission: () => 'none'
});

export function MenuPermissionProvider({
    menuConfig,
    role,
    loaded,
    children
}: {
    menuConfig: MenuConfigItem[];
    role: string;
    loaded: boolean;
    children: React.ReactNode;
}) {
    const value = useMemo<MenuPermissionContextValue>(
        () => ({
            menuConfig,
            role,
            loaded,
            canView: (key: MenuKey) => isMenuAllowedForRole(menuConfig, key, role),
            canEdit: (key: MenuKey) => isMenuEditableForRole(menuConfig, key, role),
            getPermission: (key: MenuKey) => getRoleMenuPermission(menuConfig, key, role)
        }),
        [menuConfig, role, loaded]
    );

    return (
        <MenuPermissionContext.Provider value={value}>
            {children}
        </MenuPermissionContext.Provider>
    );
}

export function useMenuPermission() {
    return useContext(MenuPermissionContext);
}
