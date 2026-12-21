'use client';

import Image from 'next/image';
import { Link, useTransitionRouter } from 'next-view-transitions';
import { Search, LogOut, X } from 'lucide-react';
import { Button } from '@/shared/ui/button';
import { useClientSession } from '@/shared/components/providers/client-session';
import { adminLogout } from '@/features/admin/actions/session';
import { usePathname, useSearchParams } from 'next/navigation';
import { useSearchParamsDebounced } from '@/features/gallery/hooks/use-search-params-debounced';
import { isGallerySearchPath, isShareGalleryPath } from '@/features/gallery/lib/gallery-selection';

import { UploadButton } from '@/features/admin/components/upload-button';
import { ThemeToggle } from './theme-toggle';

function SearchInput({
  value,
  onChange,
  className,
}: Readonly<{
  value: string;
  onChange: (val: string) => void;
  className?: string;
}>) {
  return (
    <div className={`relative w-full ${className}`}>
      <Search className="absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
      <input
        suppressHydrationWarning
        type="search"
        aria-label="Search photos"
        placeholder="Search photos..."
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full rounded-md border border-input bg-background px-9 py-2 text-sm ring-offset-background file:border-0 file:bg-transparent file:text-sm file:font-medium placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
      />
    </div>
  );
}

export function Navbar() {
  const { isAdmin, setIsAdmin } = useClientSession();
  const router = useTransitionRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const isSearchOpen = searchParams.has('fileName');
  const [searchValue, setSearchValue] = useSearchParamsDebounced('fileName');
  const isGalleryPage = isGallerySearchPath(pathname);
  const isSharePage = isShareGalleryPath(pathname);
  const showPhotographerTools = isAdmin && !isSharePage;

  const toggleSearch = () => {
    const params = new URLSearchParams(searchParams.toString());
    if (isSearchOpen) {
      params.delete('fileName');
    } else {
      params.set('fileName', '');
    }
    router.replace(`${pathname}?${params.toString()}`, { scroll: false });
  };
  const handleLogout = async () => {
    await adminLogout();
    setIsAdmin(false);
    router.push('/admin');
  };

  return (
    <nav className="sticky top-0 z-50 w-full border-b bg-background/95 backdrop-blur supports-backdrop-filter:bg-background/60">
      <div
        suppressHydrationWarning
        className="container mx-auto flex h-16 min-w-0 items-center justify-between gap-2 px-4"
      >
        <div className="flex min-w-0 items-center gap-2">
          <Link
            href="/"
            className="flex shrink-0 cursor-pointer items-center gap-2 font-bold text-xl tracking-tight"
          >
            <Image src="/icons/icon.svg" alt="" width={24} height={24} className="size-6" />
            <span className="truncate">PudduPics</span>
          </Link>
          {showPhotographerTools && (
            <div className="flex min-w-0 items-center gap-2">
              <span className="hidden rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-medium text-primary uppercase tracking-wider sm:inline">
                Admin
              </span>
              <Link
                href="/admin"
                className="hidden cursor-pointer text-sm font-medium transition-colors hover:text-primary sm:inline"
              >
                Galleries
              </Link>
            </div>
          )}
        </div>

        {isGalleryPage && (
          <div className="mx-4 hidden max-w-sm flex-1 md:flex">
            <SearchInput value={searchValue} onChange={setSearchValue} />
          </div>
        )}

        <div className="flex shrink-0 items-center gap-2">
          <ThemeToggle />
          {isGalleryPage && (
            <Button
              variant="ghost"
              size="icon"
              className="md:hidden"
              onClick={toggleSearch}
              aria-label={isSearchOpen ? 'Close search' : 'Search photos'}
            >
              {isSearchOpen ? <X className="size-5" /> : <Search className="size-5" />}
            </Button>
          )}
          {showPhotographerTools && (
            <>
              <UploadButton />
              <Button variant="ghost" size="icon" onClick={handleLogout} title="Logout">
                <LogOut className="size-5" />
              </Button>
            </>
          )}
        </div>
      </div>
      {isGalleryPage && isSearchOpen && (
        <div className="border-t p-4 md:hidden">
          <SearchInput value={searchValue} onChange={setSearchValue} />
        </div>
      )}
    </nav>
  );
}
