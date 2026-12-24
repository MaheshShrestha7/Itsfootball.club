import { adminMetadata } from '@/lib/seo';

export const generateMetadata = adminMetadata('Year in review', 'year-review', 'Check and publish the club’s year as a story');

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
