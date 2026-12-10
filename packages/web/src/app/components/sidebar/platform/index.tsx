import { useAdminNav } from '@/app/components/admin/admin-sections';
import {
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
} from '@/components/ui/sidebar-shadcn';

import { ApSidebarItem } from '../ap-sidebar-item';

export function PlatformNav() {
  const groups = useAdminNav();

  return (
    <>
      {groups.map((group) => (
        <SidebarGroup key={group.label} className="py-0">
          <SidebarGroupLabel className="h-6">{group.label}</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu className="gap-0.5">
              {group.sections.map((section) => (
                <ApSidebarItem
                  type="link"
                  key={section.id}
                  to={section.to}
                  label={section.title}
                  icon={section.icon}
                  locked={section.locked}
                  featureKey={section.featureKey}
                />
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      ))}
    </>
  );
}
