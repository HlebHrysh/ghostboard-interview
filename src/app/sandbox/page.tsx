import { redirect } from 'next/navigation';
import { getServerDeveloperUser } from '@/lib/devGuard';

export const dynamic = 'force-dynamic';

export default async function SandboxPage() {
  const devUser = await getServerDeveloperUser();
  if (!devUser && process.env.NODE_ENV !== 'development') {
    redirect('/');
  }
  redirect('/mock-interview');
}
