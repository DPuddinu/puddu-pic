'use client';

import { useRef } from 'react';
import { Link, useTransitionRouter } from 'next-view-transitions';
import { Camera, Search, LogOut, X, Pencil } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { buttonVariants } from '@/components/ui/button-variants';
import { usePhotoStore } from '@/lib/store';
import { adminLogout } from '@/app/admin/actions';
import { usePathname, useSearchParams } from 'next/navigation';
import { useSearchParamsDebounced } from '@/hooks/use-search-params-debounced';
import { UPLOAD_ACCEPT } from '@/lib/photo-editor/raw-formats';
import { setPendingLocalEditFile } from '@/lib/photo-editor/local-edit-handoff';
import { cn } from '@/lib/utils';

import { UploadButton } from './upload-button';
import { ThemeToggle } from './theme-toggle';

function SearchInput({
  value,
  onChange,
  className
}: Readonly<{
  value: string;
  onChange: (val: string) => void;
  className?: string;
}>) {
  return (
    <div className={`relative w-full ${className}`}>
      <Search className='absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground' />
      <input
        suppressHydrationWarning
        type='search'
        aria-label='Search photos'
        placeholder='Search photos...'
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className='w-full rounded-md border border-input bg-background px-9 py-2 text-sm ring-offset-background file:border-0 file:bg-transparent file:text-sm file:font-medium placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50'
      />
    </div>
  );
}

export function Navbar() {
  const { isAdmin, setIsAdmin } = usePhotoStore();
  const router = useTransitionRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const isSearchOpen = searchParams.has('fileName');
  const [searchValue, setSearchValue] = useSearchParamsDebounced('fileName');
  const isGalleryPage = pathname.startsWith('/gallery/');
  const localEditInputRef = useRef<HTMLInputElement>(null);
  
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
    router.push('/');
  };

  function handleLocalEditPick(files: FileList | null) {
    const file = files?.[0];
    if (!file) return;
    setPendingLocalEditFile(file);
    router.push('/edit');
  }

  return (
    <nav className='sticky top-0 z-50 w-full border-b bg-background/95 backdrop-blur supports-backdrop-filter:bg-background/60'>
      <div suppressHydrationWarning className='container mx-auto flex h-16 min-w-0 items-center justify-between gap-2 px-4'>
        <div className='flex min-w-0 items-center gap-2'>
          <Link href='/' className='flex shrink-0 cursor-pointer items-center gap-2 font-bold text-xl tracking-tight'>
            <Camera className='size-6 text-primary' />
            <span className='truncate'>PudduPics</span>
          </Link>
          {isAdmin && (
            <div className='flex min-w-0 items-center gap-2'>
              <span className='hidden rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-medium text-primary uppercase tracking-wider sm:inline'>
                Admin
              </span>
              <Link href='/' className='hidden cursor-pointer text-sm font-medium transition-colors hover:text-primary sm:inline'>
                Galleries
              </Link>
            </div>
          )}
        </div>

        {isGalleryPage && (
          <div className='mx-4 hidden max-w-sm flex-1 md:flex'>
            <SearchInput value={searchValue} onChange={setSearchValue} />
          </div>
        )}

        <div className='flex shrink-0 items-center gap-2'>
          <ThemeToggle />
          {isGalleryPage && (
            <Button
              variant='ghost'
              size='icon'
              className='md:hidden'
              onClick={toggleSearch}
            >
              {isSearchOpen ? <X className='size-5' /> : <Search className='size-5' />}
            </Button>
          )}
          {isAdmin && (
            <>
              <input
                ref={localEditInputRef}
                type='file'
                accept={UPLOAD_ACCEPT}
                className='hidden'
                onChange={(event) => {
                  handleLocalEditPick(event.target.files);
                  event.target.value = '';
                }}
              />
              <Button
                variant='ghost'
                size='sm'
                className='gap-2'
                onClick={() => localEditInputRef.current?.click()}
                title='Edit a photo locally'
              >
                <Pencil className='size-4' />
                <span className='hidden sm:inline'>Edit</span>
              </Button>
              <UploadButton />
              <Button variant='ghost' size='icon' onClick={handleLogout} title='Logout'>
                <LogOut className='size-5' />
              </Button>
            </>
          )}
          {!isAdmin && (
            <Link href='/edit' className={cn(buttonVariants({ variant: 'ghost', size: 'sm' }), 'gap-2')}>
              <Pencil className='size-4' />
              <span className='hidden sm:inline'>Edit</span>
            </Link>
          )}
        </div>
      </div>
      {isGalleryPage && isSearchOpen && (
        <div className='border-t p-4 md:hidden'>
          <SearchInput value={searchValue} onChange={setSearchValue} />
        </div>
      )}
    </nav>
  );
}
