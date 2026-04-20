'use client';

import Link from 'next/link';
import { Camera, Search, LogOut } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { usePhotoStore } from '@/lib/store';
import { adminLogout } from '@/app/admin/actions';
import { useRouter, usePathname } from 'next/navigation';
import { useSearchParamsDebounced } from '@/hooks/use-search-params-debounced';

import { UploadButton } from './upload-button';
import { ThemeToggle } from './theme-toggle';

export function Navbar() {
  const { isAdmin, setIsAdmin } = usePhotoStore();
  const router = useRouter();
  const pathname = usePathname();
  const [initialValue, setSearchValue] = useSearchParamsDebounced('fileName');
  console.log(initialValue);
  const isGalleryPage = pathname.startsWith('/gallery/');

  const handleLogout = async () => {
    await adminLogout();
    setIsAdmin(false);
    router.push('/');
  };

  return (
    <nav className='sticky top-0 z-50 w-full border-b bg-background/95 backdrop-blur supports-backdrop-filter:bg-background/60'>
      <div suppressHydrationWarning className='container flex h-16 items-center justify-between mx-auto px-4'>
        <div className='flex items-center gap-2'>
          <Link href='/' className='flex items-center gap-2 font-bold text-xl tracking-tight'>
            <Camera className='h-6 w-6 text-primary' />
            <span>PudduPics</span>
          </Link>
          {isAdmin && (
            <div className='flex items-center gap-2'>
              <span className='ml-2 rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-medium text-primary uppercase tracking-wider'>
                Admin
              </span>
              <Link href='/' className='text-sm font-medium hover:text-primary transition-colors'>
                Galleries
              </Link>
            </div>
          )}
        </div>

        {isGalleryPage && (
          <div className='flex-1 max-w-sm mx-4 hidden md:flex'>
            <div className='relative w-full'>
              <Search className='absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground' />
              <input
                suppressHydrationWarning
                type='search'
                placeholder='Search photos...'
                defaultValue={initialValue}
                onChange={(e) => setSearchValue(e.target.value)}
                className='w-full rounded-md border border-input bg-background px-9 py-2 text-sm ring-offset-background file:border-0 file:bg-transparent file:text-sm file:font-medium placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50'
              />
            </div>
          </div>
        )}

        <div className='flex items-center gap-2'>
          <ThemeToggle />
          {isGalleryPage && (
            <Button variant='ghost' size='icon' className='md:hidden'>
              <Search className='h-5 w-5' />
            </Button>
          )}
          {isAdmin && (
            <>
              <UploadButton />
              <Button variant='ghost' size='icon' onClick={handleLogout} title='Logout'>
                <LogOut className='h-5 w-5' />
              </Button>
            </>
          )}
        </div>
      </div>
    </nav>
  );
}
