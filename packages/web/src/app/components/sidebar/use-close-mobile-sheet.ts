import { useSidebar } from '@/components/ui/sidebar-shadcn';

export function useCloseMobileSheet() {
  const { isMobile, setOpenMobile } = useSidebar();

  return () => {
    if (isMobile) {
      setOpenMobile(false);
    }
  };
}
